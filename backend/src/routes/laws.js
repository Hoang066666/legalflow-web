const express = require('express');
const { randomUUID } = require('node:crypto');
const { pool, HttpError, asyncRoute, parseJson, optionalIsoDate, writeAuditLog } = require('../db');
const { requireAuth, requireRole, getScopeUserId } = require('../auth');
const { stripHtmlAndDecode, cleanLegalText, cleanExtractedLegalText } = require('../legalTextCleaner');
const { isCitationFound } = require('../citationMatcher');

const apiBaseUrl = (process.env.LEGAL_API_BASE_URL || 'https://api.dulieuphapluat.vn/v1').replace(/\/+$/, '');
const configuredLegalApiTimeoutMs = Number(process.env.LEGAL_API_TIMEOUT_MS);
const legalApiTimeoutMs = Number.isFinite(configuredLegalApiTimeoutMs) && configuredLegalApiTimeoutMs > 0
  ? Math.min(configuredLegalApiTimeoutMs, 120000)
  : 60000;

const officialLegalDomains = [
  'vbpl.vn',
  'vanban.chinhphu.vn',
  'congbao.chinhphu.vn',
  'moj.gov.vn',
  'quochoi.vn',
];

function cleanDateCandidate(value, fieldLabel) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    return optionalIsoDate(raw.slice(0, 10), fieldLabel);
  }
  return optionalIsoDate(raw, fieldLabel);
}

const VALID_IMPACT_LEVELS = ['high', 'medium', 'low', 'unassessed'];

function normalizeImpactLevel(value, { strict = false } = {}) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return 'unassessed';
  if (VALID_IMPACT_LEVELS.includes(raw)) return raw;
  if (strict) {
    throw new HttpError(400, 'Mức độ tác động không hợp lệ (chỉ hỗ trợ high, medium, low, unassessed).', 'INVALID_IMPACT_LEVEL');
  }
  return 'unassessed';
}

function cleanMetadataText(value, maxLength = 1000) {
  if (value === undefined || value === null) return '';
  return stripHtmlAndDecode(String(value)).replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function isUniqueViolation(error) {
  return error?.code === '23505' || /duplicate key value violates unique constraint/i.test(String(error?.message || ''));
}

function duplicateLawError(code) {
  return new HttpError(409, `Văn bản ${code} đã tồn tại trong kho dữ liệu.`, 'LAW_ALREADY_EXISTS');
}

async function findDuplicateLaw(executor, userId, code, excludeId = null) {
  const params = [userId || null, code];
  let sql = 'SELECT id, code FROM laws WHERE COALESCE(user_id, \'\') = COALESCE($1, \'\') AND code = $2';
  if (excludeId) {
    params.push(excludeId);
    sql += ' AND id <> $3';
  }
  sql += ' LIMIT 1';
  return executor.query(sql, params);
}

function mapLaw(row) {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    issuer: row.issuer || '',
    issueDate: row.issue_date_str || (row.issue_date ? String(row.issue_date).slice(0, 10) : ''),
    effectiveDate: row.effective_date_str || (row.effective_date ? String(row.effective_date).slice(0, 10) : ''),
    field: row.field || '',
    source: row.source || '',
    sourceUrl: row.source_url || '',
    status: row.status || '',
    summary: cleanMetadataText(row.summary || '', 20000),
    summaryStatus: row.summary_status || 'NOT_SUMMARIZED',
    summaryUpdatedAt: row.summary_updated_at || null,
    keyChanges: parseJson(row.key_changes, []),
    researchSummary: row.research_summary || '',
    researchContent: cleanLegalText(row.research_content || '', { preserveManualProse: row.source === 'Nhập thủ công' })
      || cleanLegalText(row.content || '', { preserveManualProse: row.source === 'Nhập thủ công' }),
    researchSources: parseJson(row.research_sources, []),
    contentStatus: row.content_status || 'PREVIEW_ONLY',
    content: cleanLegalText(row.content || '', { preserveManualProse: row.source === 'Nhập thủ công' }),
    impactLevel: normalizeImpactLevel(row.impact_level),
    actionRequired: row.action_required || '',
    affectedContractTypes: parseJson(row.affected_contract_types, []),
    affectedDemoContractIds: parseJson(row.affected_demo_contract_ids, []),
    affectedContractCount: Number(row.impact_affected_contract_count) || 0,
    highRiskContractCount: Number(row.impact_high_risk_contract_count) || 0,
    impactScannedAt: row.impact_scanned_at || null,
    impactAssessment: row.impact_assessment || '',
    apiPayload: parseJson(row.api_payload, null),
    ingestedAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

function normalizeLaw(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'Law payload must be an object.', 'INVALID_PAYLOAD');
  }

  const code = cleanMetadataText(input.code || '', 100).trim();
  const title = cleanMetadataText(input.title || '', 2000).trim();
  if (!code || !title) {
    throw new HttpError(400, 'Số hiệu và tên văn bản là bắt buộc.', 'REQUIRED_FIELDS');
  }

  const jsonArray = (value) => JSON.stringify(Array.isArray(value) ? value : []);
  const impactLevel = normalizeImpactLevel(input.impactLevel, { strict: true });
  const status = cleanMetadataText(input.status || '', 100) || 'Chưa xác định';
  const source = cleanMetadataText(input.source || '', 255) || 'api.dulieuphapluat.vn (WF07)';
  const preserveManualProse = source === 'Nhập thủ công';
  const content = cleanExtractedLegalText(input.content || '', { preserveManualProse }) || null;
  const researchContent = cleanExtractedLegalText(input.researchContent || '', { preserveManualProse }) || content || null;
  const field = cleanMetadataText(input.field || '', 100) || null;
  const sourceUrl = cleanMetadataText(input.sourceUrl || '', 1000) || null;
  return {
    id: input.id || `law-${randomUUID()}`,
    code,
    title,
    issuer: cleanMetadataText(input.issuer || '', 255) || null,
    issueDate: cleanDateCandidate(input.issueDate, 'Ngày ban hành'),
    effectiveDate: cleanDateCandidate(input.effectiveDate, 'Ngày có hiệu lực'),
    field,
    source,
    sourceUrl,
    status,
    summary: cleanMetadataText(input.summary || '', 20000) || null,
    researchSummary: cleanMetadataText(input.researchSummary || '', 20000) || null,
    keyChanges: JSON.stringify(Array.isArray(input.keyChanges) ? input.keyChanges : []),
    researchContent,
    researchSources: JSON.stringify(Array.isArray(input.researchSources) ? input.researchSources : []),
    contentStatus: cleanMetadataText(input.contentStatus || '', 30) || 'PREVIEW_ONLY',
    content,
    impactLevel,
    actionRequired: cleanMetadataText(input.actionRequired || '', 10000) || null,
    affectedContractTypes: jsonArray(input.affectedContractTypes),
    affectedDemoContractIds: jsonArray(input.affectedDemoContractIds),
    impactAssessment: cleanMetadataText(input.impactAssessment || '', 20000) || null,
    apiPayload: input.apiPayload == null ? null : JSON.stringify(input.apiPayload),
  };
}

function normalizeProviderKey(rawValue, envName) {
  const raw = String(rawValue || '').trim().replace(/^['"]|['"]$/g, '').trim();
  const escapedName = String(envName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const withoutVarPrefix = escapedName
    ? raw.replace(new RegExp(`^${escapedName}\\s*=\\s*`, 'i'), '')
    : raw;
  return withoutVarPrefix.replace(/^['"]|['"]$/g, '').replace(/^Bearer\s+/i, '').trim();
}

function requireApiToken() {
  const token = normalizeProviderKey(process.env.LEGAL_API_TOKEN, 'LEGAL_API_TOKEN');
  if (!token) {
    throw new HttpError(
      503,
      'Thiếu LEGAL_API_TOKEN trong biến môi trường backend. Vui lòng cấu hình LEGAL_API_TOKEN trong file .env rồi khởi động lại backend.',
      'LEGAL_API_NOT_CONFIGURED',
    );
  }
  return token;
}

function mapLegalApiNetworkError(error) {
  if (error.name === 'TimeoutError' || error.name === 'AbortError') {
    return new HttpError(
      504,
      `API văn bản pháp luật chưa trả phản hồi trong ${Math.round(legalApiTimeoutMs / 1000)} giây. Vui lòng thử lại sau.`,
      'LEGAL_API_TIMEOUT',
    );
  }
  const networkCode = error.cause?.code;
  return new HttpError(
    502,
    `Backend không kết nối được API văn bản pháp luật${networkCode ? ` (${networkCode})` : ''}. Kiểm tra mạng máy chủ hoặc thử lại sau.`,
    'LEGAL_API_UNREACHABLE',
  );
}

async function fetchLegalApi(pathname, query) {
  const token = requireApiToken();
  const url = new URL(`${apiBaseUrl}/${pathname.replace(/^\/+/, '')}`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value != null && value !== '') url.searchParams.set(key, String(value));
  }

  let response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(legalApiTimeoutMs),
    });
  } catch (error) {
    throw mapLegalApiNetworkError(error);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      const upstreamErr = await response.json().catch(() => null);
      const upstreamMsg = String(upstreamErr?.message || '').trim();
      throw new HttpError(
        502,
        `API văn bản pháp luật từ chối xác thực${upstreamMsg ? ` (${upstreamMsg})` : ''}. Kiểm tra LEGAL_API_TOKEN tại môi trường backend.`,
        'LEGAL_API_AUTH_FAILED',
      );
    }
    throw new HttpError(502, `API văn bản pháp luật trả HTTP ${response.status}.`, 'LEGAL_API_REQUEST_FAILED');
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError' || error.name === 'TypeError') {
      throw mapLegalApiNetworkError(error);
    }
    throw new HttpError(502, 'API văn bản pháp luật trả về JSON không hợp lệ.', 'LEGAL_API_INVALID_RESPONSE');
  }
  if (payload?.success === false) {
    throw new HttpError(502, 'API văn bản pháp luật trả về trạng thái thất bại.', 'LEGAL_API_REQUEST_FAILED');
  }
  return payload;
}

function mapApiDocument(doc) {
  const asName = (value) => (typeof value === 'string' ? value : value?.name || '');
  const rawContent = [doc.content, doc.content_preview, doc.fulltext, doc.full_text, doc.text]
    .find((value) => typeof value === 'string') || '';
  const content = cleanExtractedLegalText(rawContent) || (rawContent.trim().length <= 600 ? rawContent.trim() : '');
  return {
    apiId: doc.id || '',
    code: doc.code || '',
    title: doc.name || doc.title || '',
    issuer: asName(doc.agency) || doc.issuer || '',
    field: asName(doc.field) || '',
    status: asName(doc.status) || '',
    type: asName(doc.type) || '',
    issueDate: doc.issued_date || doc.issue_date || '',
    effectiveDate: doc.effective_date || '',
    expiredDate: doc.expired_date || null,
    sourceUrl: doc.source_url || '',
    summary: doc.summary || doc.description || '',
    content,
    apiPayload: doc,
  };
}

function requireTavilyApiKey() {
  const key = normalizeProviderKey(process.env.TAVILY_API_KEY, 'TAVILY_API_KEY');
  if (!key) {
    throw new HttpError(
      503,
      'WF07 chưa được cấu hình TAVILY_API_KEY. Thêm key vào .env rồi khởi động lại backend.',
      'TAVILY_API_NOT_CONFIGURED',
    );
  }
  return key;
}

async function fetchTavily(pathname, payload) {
  const apiKey = requireTavilyApiKey();
  let response;
  try {
    response = await fetch(`https://api.tavily.com/${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, api_key: apiKey }),
      signal: AbortSignal.timeout(60000),
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new HttpError(504, 'Tìm kiếm nguồn pháp luật quá thời gian chờ. Hãy thử lại sau.', 'TAVILY_TIMEOUT');
    }
    throw new HttpError(502, 'Backend không kết nối được dịch vụ tìm kiếm nguồn pháp luật.', 'TAVILY_UNREACHABLE');
  }
  if (!response.ok) {
    throw new HttpError(
      502,
      `Dịch vụ tìm kiếm nguồn pháp luật trả HTTP ${response.status}. Kiểm tra TAVILY_API_KEY và quota.`,
      response.status === 401 || response.status === 403 ? 'TAVILY_AUTH_FAILED' : 'TAVILY_REQUEST_FAILED',
    );
  }
  try {
    return await response.json();
  } catch {
    throw new HttpError(502, 'Dịch vụ tìm kiếm nguồn pháp luật trả JSON không hợp lệ.', 'TAVILY_INVALID_RESPONSE');
  }
}

function isOfficialLegalUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return officialLegalDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function isProviderLegalUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && url.hostname.toLowerCase() === 'dulieuphapluat.vn'
      && url.pathname.startsWith('/van-ban/');
  } catch {
    return false;
  }
}

function isResearchSourceUrl(value) {
  return isOfficialLegalUrl(value) || isProviderLegalUrl(value);
}

function canonicalResearchUrl(value) {
  const url = new URL(value);
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

function normalizeLegalCode(value) {
  return String(value || '')
    .normalize('NFC')
    .toLocaleUpperCase('vi')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Z0-9]/g, '');
}

function legalCodeTokens(value) {
  return String(value || '')
    .normalize('NFC')
    .toLocaleUpperCase('vi')
    .replace(/Đ/g, 'D')
    .match(/[A-Z0-9]+/g) || [];
}

function hasExactLegalCode(value, code) {
  const actual = legalCodeTokens(value);
  const expected = legalCodeTokens(code);
  if (!expected.length || actual.length < expected.length) return false;
  return actual.some((_, index) => expected.every((token, offset) => actual[index + offset] === token));
}

const genericLegalTitleTokens = new Set([
  'cua', 'va', 've', 'so', 'sohieu', 'veviec', 'banhanh', 'quydinh', 'motso',
  'dieu', 'khoan', 'luat', 'nghi', 'dinh', 'quyet', 'thong', 'tu', 'ngay',
  'nam', 'quoc', 'hoi', 'chinh', 'phu', 'bo', 'ubnd', 'uy', 'ban', 'nhan',
  'dan', 'sua', 'doi', 'bo', 'sung',
]);

function normalizeLegalTitleTokens(value) {
  return [...new Set(
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('vi')
      .replace(/đ/g, 'd')
      .match(/[a-z0-9]+/g)
      ?.filter((token) => token.length > 2 && !genericLegalTitleTokens.has(token)) || [],
  )];
}

function hasMatchingLegalTitle(value, title) {
  const expected = normalizeLegalTitleTokens(title);
  if (!expected.length) return false;
  const actual = new Set(normalizeLegalTitleTokens(value));
  const matched = expected.filter((token) => actual.has(token)).length;
  const threshold = expected.length < 3 ? expected.length : Math.max(2, Math.ceil(expected.length * 0.5));
  return matched >= threshold;
}

function limitWords(value, wordLimit) {
  const text = String(value || '').trim();
  const wordMatches = [...text.matchAll(/\S+/g)];
  if (wordMatches.length <= wordLimit) return { text, wordCount: wordMatches.length };
  const end = wordMatches[wordLimit - 1].index + wordMatches[wordLimit - 1][0].length;
  return { text: text.slice(0, end).trim(), wordCount: wordLimit };
}

function parseVnDateFromText(labelRegex, text) {
  const m = String(text || '').match(new RegExp(`${labelRegex.source}[^\\d\\n]{0,16}(\\d{1,2})[-/](\\d{1,2})[-/](\\d{4})`, 'i'));
  if (!m) return '';
  const day = m[1].padStart(2, '0');
  const month = m[2].padStart(2, '0');
  const year = m[3];
  const iso = `${year}-${month}-${day}`;
  return Number.isNaN(Date.parse(iso)) ? '' : iso;
}

function inferLawField(text) {
  const fullLower = String(text || '').toLocaleLowerCase('vi');
  const head = fullLower.slice(0, 500);
  const matchScope = (regex) => regex.test(head) || regex.test(fullLower);

  if (/(giao\s*thông\s*(?:vận\s*tải|đường\s*bộ|đường\s*thủy|hàng\s*không|đường\s*sắt)|vận\s*tải|đăng\s*kiểm|đối\s*tác\s*công\s*tư|\bppp\b|\bbgtvt\b)/i.test(head)) {
    return 'Thương mại & Dịch vụ';
  }
  if (matchScope(/(dữ\s*liệu(?:\s*cá\s*nhân|\s*khách\s*hàng|\s*người\s*dùng)?|an\s*ninh\s*mạng|công\s*nghệ\s*(?:thông\s*tin|số)|viễn\s*thông|chuyển\s*đổi\s*số|phần\s*mềm|chữ\s*ký\s*số|giao\s*dịch\s*điện\s*tử)/i)) {
    return 'Công nghệ & Dữ liệu';
  }
  if (matchScope(/(thuế|hóa\s*đơn|\bgtgt\b|\bvat\b|hải\s*quan|phí\s*và\s*lệ\s*phí)/i)) return 'Thuế & Hóa đơn';
  if (matchScope(/(lao\s*động|tiền\s*lương|bảo\s*hiểm\s*xã\s*hội|công\s*đoàn|nhân\s*sự)/i)) return 'Lao động & Tiền lương';
  if (matchScope(/(đất\s*đai|bất\s*động\s*sản|nhà\s*ở|kinh\s*doanh\s*bất\s*động\s*sản|quyền\s*sử\s*dụng\s*đất)/i)) return 'Bất động sản & Đất đai';
  if (matchScope(/(hợp\s*đồng\s*thương\s*mại|mua\s*bán\s*hàng\s*hóa|cung\s*ứng\s*dịch\s*vụ)/i)) return 'Thương mại & Dịch vụ';
  if (matchScope(/(doanh\s*nghiệp|đầu\s*tư|đấu\s*thầu|phá\s*sản|khu\s*công\s*nghệ\s*cao)/i)) return 'Doanh nghiệp & Đầu tư';
  if (/(thương\s*mại|dịch\s*vụ)/i.test(head)) return 'Thương mại & Dịch vụ';
  return 'Pháp luật Việt Nam';
}

function inferLawType(titleText, codeText) {
  const t = String(titleText || '').toLocaleLowerCase('vi');
  const c = String(codeText || '').toLocaleUpperCase('vi');
  if (t.includes('bộ luật')) return 'Bộ luật';
  if (t.startsWith('luật') || /\/QH\d+$/i.test(c)) return 'Luật';
  if (t.includes('nghị định') || /\/NĐ-CP$/i.test(c)) return 'Nghị định';
  if (t.includes('thông tư') || /\/TT-/i.test(c)) return 'Thông tư';
  if (t.includes('quyết định') || /\/QĐ-/i.test(c)) return 'Quyết định';
  if (t.includes('nghị quyết') || /\/NQ-/i.test(c)) return 'Nghị quyết';
  return 'Văn bản QPPL';
}

function cleanTavilySearchSnippet(rawSnippet) {
  let text = String(rawSnippet || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\bImage\s+\d+\s*:?\s*/gi, ' ')
    .replace(/(?:^|\s)[-*•]?\s*[\p{L}\s.]{2,30}\d{1,2}°\s*-\s*\d{1,2}°(?:\s*icon)?/giu, ' ')
    .replace(/\b(?:TRANG CHỦ|GIỚI THIỆU|TIN TỨC\s*[-–]?\s*SỰ KIỆN|LIÊN HỆ|ĐĂNG NHẬP|ĐĂNG KÝ|AI PHÁP LUẬT|Xem cỡ chữ|Đọc bài viết|In trang)\b/gi, ' ')
    .replace(/\|\s*[-| ]+\s*\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  text = text.replace(/^[-*•|\s.:]+/, '').trim();
  return text;
}

function extractTavilyLegalCandidate(result) {
  if (!result || !isResearchSourceUrl(result.url)) return null;
  const rawTitle = String(result.title || '').replace(/\s+/g, ' ').trim();
  const rawContent = String(result.content || '').replace(/\s+/g, ' ').trim();
  const snippet = cleanTavilySearchSnippet(rawContent) || rawContent;
  const codePattern = /\b(\d{1,4}\/\d{4}\/(?:QH\d+|NĐ-CP|UBTVQH\d+|NQ-CP|PL-UBTVQH\d+|[A-ZĐ]{1,4}-[A-ZĐ0-9-]+))\b/iu;
  const titleMatch = rawTitle.match(codePattern);
  const urlLower = String(result.url || '').toLowerCase();
  const isNewsArticle = /chi-tiet-tin|\/tin-tuc\/|\/bai-viet\//i.test(urlLower);
  const isDetailUrl = !isNewsArticle && /(?:docid=|itemid=|\/van-ban\/)/i.test(urlLower);
  const snippetMatch = (!titleMatch && isDetailUrl) ? snippet.slice(0, 260).match(codePattern) : null;
  const code = String(titleMatch?.[1] || snippetMatch?.[1] || '').trim().toUpperCase();
  if (!code || !normalizeLegalCode(code)) return null;
  let hostname = '';
  try {
    hostname = new URL(result.url).hostname.toLowerCase();
  } catch {
    hostname = '';
  }
  const priority = (titleMatch ? 2 : 0)
    + (/^(?:vbpl\.vn|vanban\.chinhphu\.vn|congbao\.chinhphu\.vn|dulieuphapluat\.vn)$/.test(hostname) ? 2 : 0)
    + (isNewsArticle ? -2 : 0);

  let issuer = '';
  const issuerMatch = rawTitle.match(/của\s+([^:]+):/i);
  if (issuerMatch) issuer = issuerMatch[1].trim();
  if (!issuer) {
    if (/\/QH\d+$/i.test(code)) issuer = 'Quốc hội';
    else if (/\/NĐ-CP$/i.test(code)) issuer = 'Chính phủ';
    else issuer = 'Cơ quan nhà nước';
  }

  let cleanTitle = rawTitle;
  const colonIdx = rawTitle.indexOf(':');
  if (colonIdx > 0 && colonIdx < rawTitle.length - 8) {
    cleanTitle = rawTitle.slice(colonIdx + 1).trim();
  }
  cleanTitle = cleanTitle.replace(/\s+\.\.\.$/, '').trim() || `Văn bản ${code}`;

  const issueDate = parseVnDateFromText(/ngày\s*ban\s*hành/, snippet);
  const effectiveDate = parseVnDateFromText(/ngày\s*(?:có\s*)?hiệu\s*lực/, snippet);
  const status = /hết hiệu lực/i.test(`${rawTitle} ${snippet.slice(0, 240)}`) ? 'Hết hiệu lực' : 'Chưa xác định';
  const type = inferLawType(cleanTitle, code);
  const field = inferLawField(`${cleanTitle} ${snippet.slice(0, 200)}`);
  const yearMatch = code.match(/\/(\d{4})\//);
  const year = yearMatch ? Number(yearMatch[1]) : 0;

  const compact = {
    c: code,
    t: cleanTitle.slice(0, 150),
    i: issuer.slice(0, 60),
    f: field.slice(0, 50),
    y: type.slice(0, 30),
    s: status.slice(0, 35),
    id: issueDate,
    ed: effectiveDate,
    u: String(result.url || '').slice(0, 220),
  };
  const apiId = `tvly_${Buffer.from(JSON.stringify(compact), 'utf8').toString('base64url')}`;
  return {
    year,
    priority,
    isRepealed: status === 'Hết hiệu lực',
    doc: {
      id: apiId,
      code,
      name: compact.t,
      agency: compact.i,
      field: compact.f,
      status: compact.s,
      type: compact.y,
      issued_date: compact.id,
      effective_date: compact.ed,
      expired_date: null,
      source_url: compact.u,
      summary: snippet.slice(0, 280),
      content: '',
      _tavilyMeta: { source: 'tavily-fallback', url: compact.u },
    },
  };
}

function decodeTavilyDocId(rawId) {
  const token = String(rawId || '').trim();
  if (!token.startsWith('tvly_')) return null;
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(token.slice(5), 'base64url').toString('utf8'));
  } catch {
    throw new HttpError(400, 'Mã tài liệu Tavily không hợp lệ.', 'INVALID_TAVILY_DOC_ID');
  }
  const code = String(parsed?.c || '').trim();
  const title = String(parsed?.t || '').trim();
  const sourceUrl = String(parsed?.u || '').trim();
  if (!code || !normalizeLegalCode(code) || !title || !isResearchSourceUrl(sourceUrl)) {
    throw new HttpError(400, 'Thông tin tài liệu Tavily không hợp lệ.', 'INVALID_TAVILY_DOC_ID');
  }
  return {
    apiId: token,
    code,
    title,
    issuer: String(parsed?.i || ''),
    field: String(parsed?.f || ''),
    status: String(parsed?.s || 'Chưa xác định'),
    type: String(parsed?.y || ''),
    issueDate: String(parsed?.id || ''),
    effectiveDate: String(parsed?.ed || ''),
    expiredDate: null,
    sourceUrl,
    summary: '',
    content: '',
    apiPayload: { source: 'tavily-fallback', url: sourceUrl },
  };
}

async function runTavilyCandidateSearch(q, perPage, searchDepth = 'advanced', includeCountry = true) {
  const payload = {
    query: `${q} văn bản quy phạm pháp luật số hiệu`,
    search_depth: searchDepth,
    max_results: Math.max(8, perPage * 3),
    include_domains: [...officialLegalDomains, 'dulieuphapluat.vn'],
    include_domains_mode: 'restrict',
    topic: 'general',
  };
  if (includeCountry) payload.country = 'vietnam';

  const search = await fetchTavily('search', payload);
  const byCode = new Map();
  for (const result of (Array.isArray(search.results) ? search.results : [])) {
    const parsed = extractTavilyLegalCandidate(result);
    if (!parsed) continue;
    const key = normalizeLegalCode(parsed.doc.code);
    const existing = byCode.get(key);
    if (!existing || (!parsed.isRepealed && existing.isRepealed) || (parsed.isRepealed === existing.isRepealed && parsed.priority > existing.priority)) {
      byCode.set(key, parsed);
    }
  }
  return [...byCode.values()]
    .sort((a, b) => Number(a.isRepealed) - Number(b.isRepealed) || b.priority - a.priority || b.year - a.year)
    .slice(0, perPage)
    .map((entry) => entry.doc);
}

async function searchLegalDocumentsViaTavily(q, perPage) {
  try {
    const docs = await runTavilyCandidateSearch(q, perPage, 'advanced', true);
    if (docs.length) return docs;
  } catch (err) {
    console.warn('WF07 Tavily advanced search retry with basic depth:', err?.message || err);
  }
  return runTavilyCandidateSearch(q, perPage, 'basic', false);
}

async function searchLegalResearchCandidates(code, title, issuer) {
  const search = await fetchTavily('search', {
    query: `"${code}" "${title}" ${issuer} văn bản pháp luật`,
    search_depth: 'advanced',
    max_results: 10,
    include_domains: [...officialLegalDomains, 'dulieuphapluat.vn'],
    include_domains_mode: 'restrict',
    include_raw_content: 'text',
    topic: 'general',
    country: 'vietnam',
  });
  const candidateUrls = new Set();
  return (Array.isArray(search.results) ? search.results : [])
    .filter((result) => isResearchSourceUrl(result.url))
    .filter((result) => {
      let decodedUrl = result.url || '';
      try {
        decodedUrl = decodeURIComponent(decodedUrl);
      } catch {
        decodedUrl = result.url || '';
      }
      const identity = `${result.title || ''} ${decodedUrl}`;
      return hasExactLegalCode(identity, code) && hasMatchingLegalTitle(identity, title);
    })
    .map((result) => ({
      title: String(result.title || '').slice(0, 500),
      url: result.url,
      rawContent: result.raw_content || '',
      sourceType: isOfficialLegalUrl(result.url) ? 'OFFICIAL_GOVERNMENT_PORTAL' : 'API_PROVIDER_PAGE',
    }))
    .filter((result) => {
      const canonicalUrl = canonicalResearchUrl(result.url);
      if (candidateUrls.has(canonicalUrl)) return false;
      candidateUrls.add(canonicalUrl);
      return true;
    })
    .slice(0, 2);
}

async function extractResearchSourcesFromCandidates(candidates) {
  if (!candidates.length) return [];
  const extracted = await fetchTavily('extract', {
    urls: candidates.map((result) => result.url),
    extract_depth: 'advanced',
    format: 'text',
  });
  const extractedByUrl = new Map(
    (Array.isArray(extracted.results) ? extracted.results : [])
      .filter((result) => isResearchSourceUrl(result.url))
      .map((result) => [canonicalResearchUrl(result.url), result.raw_content || result.content || '']),
  );
  return candidates.map((candidate) => {
    const extractedContent = String(extractedByUrl.get(canonicalResearchUrl(candidate.url)) || '').trim();
    const searchContent = String(candidate.rawContent || '').trim();
    const hasExtractedContent = extractedContent.length >= 100;
    const content = cleanExtractedLegalText(hasExtractedContent ? extractedContent : searchContent);
    return {
      title: String(candidate.title || '').slice(0, 500),
      url: candidate.url,
      content,
      extractionMethod: hasExtractedContent
        ? 'EXTRACTED'
        : searchContent.length >= 100 ? 'SEARCH_RAW_CONTENT' : 'NOT_EXTRACTED',
      sourceType: candidate.sourceType,
    };
  }).filter((source) => source.content.length >= 100);
}

async function resolveLegalDocumentById(apiDocId) {
  const tavilyDoc = decodeTavilyDocId(apiDocId);
  if (tavilyDoc) return tavilyDoc;
  const payload = await fetchLegalApi(`legal-documents/${encodeURIComponent(apiDocId)}`);
  const detail = payload.data || payload.result || payload;
  return mapApiDocument(detail);
}

async function performLegalResearch({ code, title, issuer = '', sourceUrl = '' }) {
  const cleanCode = String(code || '').trim();
  const cleanTitle = String(title || '').trim();
  const cleanIssuer = String(issuer || '').trim();
  const providerSourceUrl = String(sourceUrl || '').trim();

  if (!cleanCode || !cleanTitle) {
    throw new HttpError(400, 'Số hiệu và tên văn bản là bắt buộc để tra cứu.', 'LEGAL_RESEARCH_FIELDS_REQUIRED');
  }
  if (!normalizeLegalCode(cleanCode)) {
    throw new HttpError(400, 'Số hiệu văn bản không hợp lệ để tra cứu.', 'LEGAL_RESEARCH_CODE_INVALID');
  }

  const providedSource = (() => {
    if (isProviderLegalUrl(providerSourceUrl)) {
      const normalizedPath = normalizeLegalCode(new URL(providerSourceUrl).pathname);
      if (!normalizedPath.includes(normalizeLegalCode(cleanCode))) return null;
      return { title: cleanTitle, url: providerSourceUrl, sourceType: 'API_PROVIDER_PAGE' };
    }
    if (isOfficialLegalUrl(providerSourceUrl)) {
      return { title: cleanTitle, url: providerSourceUrl, sourceType: 'OFFICIAL_GOVERNMENT_PORTAL' };
    }
    return null;
  })();

  let sources = [];
  if (providedSource) {
    try {
      sources = await extractResearchSourcesFromCandidates([providedSource]);
    } catch {
      sources = [];
    }
  }
  if (!sources.length) {
    const candidates = await searchLegalResearchCandidates(cleanCode, cleanTitle, cleanIssuer);
    if (!candidates.length && !providedSource) {
      throw new HttpError(
        404,
        `Không tìm thấy trang trích xuất phù hợp cho văn bản ${cleanCode}.`,
        'OFFICIAL_LEGAL_SOURCE_NOT_FOUND',
      );
    }
    sources = await extractResearchSourcesFromCandidates(candidates);
  }

  if (!sources.length) {
    throw new HttpError(
      422,
      `Tavily không trích xuất được nội dung trang cho ${cleanCode}.`,
      'OFFICIAL_SOURCE_CONTENT_UNAVAILABLE',
    );
  }

  const limitedContent = limitWords(sources.map((source) => source.content).join('\n\n'), 5000);
  if (!limitedContent.text) {
    throw new HttpError(422, `Trang ${cleanCode} không có nội dung văn bản trích xuất để lưu.`, 'OFFICIAL_SOURCE_CONTENT_UNAVAILABLE');
  }

  return {
    code: cleanCode,
    title: cleanTitle,
    researchContent: limitedContent.text,
    wordCount: limitedContent.wordCount,
    sources: sources.map(({ title: sourceTitle, url, extractionMethod, sourceType }) => ({
      title: sourceTitle,
      url,
      extractionMethod,
      sourceType,
    })),
    sourceCount: sources.length,
    contentStatus: 'TAVILY_EXTRACTED',
  };
}

async function ingestLawByApiDocId(apiDocId, userId, username = 'admin') {
  const cleanApiDocId = String(apiDocId || '').trim();
  if (!cleanApiDocId) {
    throw new HttpError(400, 'Thiếu apiDocId của văn bản cần thu thập.', 'API_DOC_ID_REQUIRED');
  }

  const resolvedDoc = await resolveLegalDocumentById(cleanApiDocId);
  const existing = await findDuplicateLaw(pool, userId, resolvedDoc.code);
  if (existing.rows.length) {
    return {
      status: 'ALREADY_STORED',
      lawId: existing.rows[0].id,
      lawCode: existing.rows[0].code,
    };
  }

  let research = null;
  try {
    research = await performLegalResearch({
      code: resolvedDoc.code,
      title: resolvedDoc.title,
      issuer: resolvedDoc.issuer,
      sourceUrl: resolvedDoc.sourceUrl,
    });
  } catch (researchErr) {
    if (!resolvedDoc.content || resolvedDoc.content.trim().length < 100) {
      throw researchErr;
    }
  }

  const normalized = normalizeLaw({
    code: resolvedDoc.code,
    title: resolvedDoc.title,
    issuer: resolvedDoc.issuer || 'Cơ quan nhà nước',
    issueDate: resolvedDoc.issueDate || null,
    effectiveDate: resolvedDoc.effectiveDate || null,
    field: resolvedDoc.field || 'Pháp luật Việt Nam',
    source: resolvedDoc.apiPayload?.source === 'tavily-fallback' ? 'Tavily Official Portal (WF07)' : 'api.dulieuphapluat.vn (WF07)',
    sourceUrl: resolvedDoc.sourceUrl || null,
    status: resolvedDoc.status || 'Chưa xác định',
    summary: resolvedDoc.summary || '',
    researchContent: research?.researchContent || null,
    researchSources: research?.sources || (resolvedDoc.sourceUrl ? [{ title: resolvedDoc.title, url: resolvedDoc.sourceUrl, sourceType: 'OFFICIAL_GOVERNMENT_PORTAL' }] : []),
    contentStatus: research?.contentStatus || 'PREVIEW_ONLY',
    content: research?.researchContent || resolvedDoc.content || resolvedDoc.summary || '',
    apiPayload: resolvedDoc.apiPayload || null,
  });

  let rows;
  try {
    ({ rows } = await pool.query(
    `INSERT INTO laws (
       id, user_id, code, title, issuer, issue_date, effective_date, field, source, source_url, status,
       summary, research_summary, key_changes, research_content, research_sources, content_status, content,
       impact_level, action_required, affected_contract_types, affected_demo_contract_ids,
       impact_assessment, api_payload
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
       $12, $13, $14::jsonb, $15, $16::jsonb, $17, $18, $19, $20,
       $21::jsonb, $22::jsonb, $23, $24::jsonb
     )
     RETURNING id, code, title`,
    [
      normalized.id, userId, normalized.code, normalized.title, normalized.issuer, normalized.issueDate,
      normalized.effectiveDate, normalized.field, normalized.source, normalized.sourceUrl, normalized.status,
      normalized.summary, normalized.researchSummary, normalized.keyChanges, normalized.researchContent,
      normalized.researchSources, normalized.contentStatus, normalized.content, normalized.impactLevel,
      normalized.actionRequired, normalized.affectedContractTypes, normalized.affectedDemoContractIds,
      normalized.impactAssessment, normalized.apiPayload,
    ],
    ));
  } catch (error) {
    if (isUniqueViolation(error)) {
      const existingLaw = await findDuplicateLaw(pool, userId, normalized.code);
      if (existingLaw.rows.length) {
        return {
          status: 'ALREADY_STORED',
          lawId: existingLaw.rows[0].id,
          lawCode: existingLaw.rows[0].code,
        };
      }
      throw duplicateLawError(normalized.code);
    }
    throw error;
  }

  await writeAuditLog(pool, 'WF07', 'LAW_INGESTED', 'SUCCESS', `Thu thập văn bản ${rows[0].code} qua WF07`, {
    lawId: rows[0].id,
    lawCode: rows[0].code,
    contentStatus: normalized.contentStatus,
    wordCount: research?.wordCount || 0,
    by: username,
  }, userId);

  return {
    status: 'SUCCESS',
    lawId: rows[0].id,
    lawCode: rows[0].code,
    title: rows[0].title,
    wordCount: research?.wordCount || 0,
    sourceCount: research?.sourceCount || 0,
    contentStatus: normalized.contentStatus,
  };
}

function createLawsRouter() {
  const router = express.Router();

  router.get('/api/laws', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT l.*,
              TO_CHAR(l.issue_date, 'YYYY-MM-DD') AS issue_date_str,
              TO_CHAR(l.effective_date, 'YYYY-MM-DD') AS effective_date_str,
              COALESCE(impacts.affected_contract_count, 0)::int AS impact_affected_contract_count,
              COALESCE(impacts.high_risk_contract_count, 0)::int AS impact_high_risk_contract_count,
              latest_scan.scanned_at AS impact_scanned_at
       FROM laws l
       LEFT JOIN LATERAL (
         SELECT COUNT(*) FILTER (WHERE risk_level IN ('HIGH', 'MEDIUM')) AS affected_contract_count,
                COUNT(*) FILTER (WHERE risk_level = 'HIGH') AS high_risk_contract_count
         FROM contract_law_impacts
         WHERE law_id = l.id
       ) impacts ON TRUE
       LEFT JOIN LATERAL (
         SELECT created_at AS scanned_at
         FROM system_audit_logs
         WHERE workflow_code = 'WF09'
           AND event_type = 'IMPACT_ANALYSIS_COMPLETED'
           AND status = 'SUCCESS'
           AND payload->>'lawId' = l.id
         ORDER BY id DESC
         LIMIT 1
       ) latest_scan ON TRUE
       WHERE ($1::text IS NULL OR l.user_id = $1)
       ORDER BY l.created_at DESC, l.code`,
      [userId],
    );
    res.json(rows.map(mapLaw));
  }));

  router.get('/api/laws/:id', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT *, TO_CHAR(issue_date, 'YYYY-MM-DD') AS issue_date_str,
              TO_CHAR(effective_date, 'YYYY-MM-DD') AS effective_date_str
       FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)`,
      [req.params.id, userId],
    );
    if (!rows.length) throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
    res.json({ success: true, data: mapLaw(rows[0]) });
  }));

  router.get('/api/wf09/scan-context', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const lawId = String(req.query.lawId || '').trim();
    if (!lawId) {
      throw new HttpError(400, 'Thiếu lawId để quét tác động hợp đồng.', 'LAW_ID_REQUIRED');
    }

    const lawResult = await pool.query(
      `SELECT id, code, title, field, TO_CHAR(effective_date, 'YYYY-MM-DD') AS effective_date, summary, key_changes
       FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)`,
      [lawId, userId],
    );
    if (!lawResult.rows.length) {
      throw new HttpError(404, 'Không tìm thấy văn bản pháp luật cần quét.', 'LAW_NOT_FOUND');
    }

    const contractResult = await pool.query(
      `SELECT c.id, c.title, c.partner, c.type, c.stage,
              TO_CHAR(c.start_date, 'YYYY-MM-DD') AS start,
              TO_CHAR(c.end_date, 'YYYY-MM-DD') AS "end",
              c.content,
              COALESCE(
                json_agg(json_build_object(
                  'id', cc.id,
                  'number', cc.clause_number,
                  'title', cc.clause_title,
                  'content', cc.clause_content
                ) ORDER BY cc.id) FILTER (WHERE cc.id IS NOT NULL),
                '[]'::json
              ) AS clauses
       FROM contracts c
       LEFT JOIN contract_clauses cc ON cc.contract_id = c.id
       WHERE c.stage IN ('draft', 'signed', 'in_progress')
         AND ($1::text IS NULL OR c.user_id = $1)
       GROUP BY c.id
       ORDER BY c.updated_at DESC, c.id`,
      [userId],
    );
    const law = lawResult.rows[0];
    res.json({
      success: true,
      data: {
        lawContext: {
          lawId: law.id,
          lawCode: law.code,
          lawTitle: law.title,
          field: law.field || '',
          effectiveDate: law.effective_date || null,
          summary: law.summary || '',
          keyChanges: parseJson(law.key_changes, []),
        },
        activeContracts: contractResult.rows,
        totalContractsLoaded: contractResult.rowCount,
      },
    });
  }));

  router.get('/api/laws/:id/wf09-impacts', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const client = await pool.connect();
    let lawResult;
    let impactResult;
    let scanResult;
    try {
      lawResult = await client.query('SELECT id FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [req.params.id, userId]);
      if (!lawResult.rows.length) {
        throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
      }
      // Sequential queries on one pooled client: avoids opening parallel
      // connections per request (which saturated the pool and triggered
      // "timeout exceeded when trying to connect" under UI polling).
      impactResult = await client.query(
        `SELECT i.contract_id AS "contractId", c.title AS "contractTitle",
                c.partner, c.type AS "contractType", c.stage, i.risk_level AS "riskLevel",
                i.matched_clause AS "matchedClause", i.impact_assessment AS "impactAssessment",
                i.action_required AS "actionRequired", i.addendum_sample AS "addendumSample",
                i.status, i.scanned_at AS "scannedAt"
         FROM contract_law_impacts i
         JOIN contracts c ON c.id = i.contract_id
         WHERE i.law_id = $1
         ORDER BY CASE i.risk_level WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END, c.title`,
        [req.params.id],
      );
      scanResult = await client.query(
        `SELECT created_at AS "scannedAt",
                payload->>'totalContractsScanned' AS "totalContractsScanned",
                payload->>'affectedContractsCount' AS "affectedContractsCount",
                payload->>'highRiskCount' AS "highRiskCount",
                payload->>'mediumRiskCount' AS "mediumRiskCount"
         FROM system_audit_logs
         WHERE workflow_code = 'WF09'
           AND event_type = 'IMPACT_ANALYSIS_COMPLETED'
           AND status = 'SUCCESS'
           AND payload->>'lawId' = $1
         ORDER BY id DESC
         LIMIT 1`,
        [req.params.id],
      );
    } finally {
      client.release();
    }
    const scan = scanResult.rows[0];
    res.json({
      success: true,
      data: impactResult.rows,
      scan: scan
        ? {
            ...scan,
            totalContractsScanned: Number(scan.totalContractsScanned) || 0,
            affectedContractsCount: Number(scan.affectedContractsCount) || 0,
            highRiskCount: Number(scan.highRiskCount) || 0,
            mediumRiskCount: Number(scan.mediumRiskCount) || 0,
          }
        : null,
    });
  }));

  router.patch('/api/laws/:id/impacts/:contractId', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const status = String(req.body?.status || '').trim().toUpperCase();
    if (!['PENDING_REVIEW', 'ADDENDUM_DRAFTED', 'RESOLVED'].includes(status)) {
      throw new HttpError(400, 'Trạng thái xử lý tác động không hợp lệ.', 'INVALID_IMPACT_STATUS');
    }
    const { rows } = await pool.query(
      `UPDATE contract_law_impacts i
       SET status = $3
       FROM laws l
       WHERE i.law_id = $1 AND i.contract_id = $2 AND l.id = i.law_id AND ($4::text IS NULL OR l.user_id = $4)
       RETURNING i.law_id AS "lawId", i.contract_id AS "contractId", i.risk_level AS "riskLevel", i.status`,
      [req.params.id, req.params.contractId, status, userId],
    );
    if (!rows.length) {
      throw new HttpError(404, 'Không tìm thấy bản ghi tác động cần cập nhật.', 'IMPACT_NOT_FOUND');
    }
    res.json({ success: true, data: rows[0] });
  }));

  router.get('/api/wf09/impact-summary', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT
         COUNT(DISTINCT i.contract_id) FILTER (WHERE i.risk_level IN ('HIGH', 'MEDIUM'))::int AS "affectedContractCount",
         COUNT(DISTINCT i.contract_id) FILTER (WHERE i.risk_level = 'HIGH')::int AS "highRiskContractCount",
         COUNT(DISTINCT i.law_id)::int AS "scannedLawCount",
         MAX(i.scanned_at) AS "latestScanAt"
       FROM contract_law_impacts i
       JOIN laws l ON l.id = i.law_id
       WHERE ($1::text IS NULL OR l.user_id = $1)`,
      [userId],
    );
    res.json({ success: true, data: rows[0] });
  }));

  router.post('/api/wf09/impact-results', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const lawId = typeof req.body?.lawId === 'string' ? req.body.lawId.trim() : '';
    const details = req.body?.details;
    if (!lawId) {
      throw new HttpError(400, 'Thiếu lawId để lưu kết quả WF09.', 'LAW_ID_REQUIRED');
    }
    if (!Array.isArray(details) || details.length > 500) {
      throw new HttpError(400, 'Danh sách kết quả WF09 không hợp lệ.', 'INVALID_IMPACT_RESULTS');
    }

    const normalizedDetails = details.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new HttpError(400, `Kết quả hợp đồng ${index + 1} không hợp lệ.`, 'INVALID_IMPACT_RESULT');
      }
      const contractId = typeof item.contractId === 'string' ? item.contractId.trim() : '';
      const riskLevel = typeof item.riskLevel === 'string' ? item.riskLevel.trim().toUpperCase() : '';
      const matchedClause = typeof item.matchedClause === 'string' ? item.matchedClause.trim().slice(0, 255) : '';
      const impactAssessment = typeof item.impactAssessment === 'string' ? item.impactAssessment.trim() : '';
      const actionRequired = typeof item.actionRequired === 'string' ? item.actionRequired.trim() : '';
      const addendumSample = typeof item.addendumClauseSample === 'string'
        ? item.addendumClauseSample.trim()
        : typeof item.addendumSample === 'string' ? item.addendumSample.trim() : '';
      if (!contractId || !['HIGH', 'MEDIUM', 'LOW'].includes(riskLevel) || !impactAssessment) {
        throw new HttpError(400, `Kết quả hợp đồng ${index + 1} thiếu mã hợp đồng, mức rủi ro hoặc đánh giá.`, 'INVALID_IMPACT_RESULT');
      }
      if (contractId.length > 64 || impactAssessment.length > 10000
          || actionRequired.length > 10000 || addendumSample.length > 10000) {
        throw new HttpError(400, `Kết quả hợp đồng ${index + 1} vượt giới hạn dữ liệu.`, 'IMPACT_RESULT_TOO_LARGE');
      }
      return { contractId, riskLevel, matchedClause, impactAssessment, actionRequired, addendumSample };
    });

    const contractIds = normalizedDetails.map((item) => item.contractId);
    if (new Set(contractIds).size !== contractIds.length) {
      throw new HttpError(400, 'Danh sách kết quả WF09 có hợp đồng trùng lặp.', 'DUPLICATE_IMPACT_CONTRACT');
    }

    const userId = getScopeUserId(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lawResult = await client.query('SELECT id, code, user_id FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2) FOR UPDATE', [lawId, userId]);
      if (!lawResult.rows.length) {
        throw new HttpError(404, 'Không tìm thấy văn bản pháp luật cần lưu kết quả.', 'LAW_NOT_FOUND');
      }
      const ownerId = lawResult.rows[0].user_id || userId;
      if (contractIds.length) {
        const contractResult = await client.query(
          `SELECT id, title, partner, type, stage
           FROM contracts WHERE id = ANY($1::varchar[]) AND ($2::text IS NULL OR user_id = $2)`,
          [contractIds, ownerId],
        );
        if (contractResult.rowCount !== contractIds.length) {
          throw new HttpError(422, 'Kết quả WF09 có hợp đồng không tồn tại trong kho.', 'CONTRACT_NOT_FOUND');
        }

        const contractById = new Map(contractResult.rows.map((row) => [row.id, row]));
        await client.query('DELETE FROM contract_law_impacts WHERE law_id = $1', [lawId]);
        for (const item of normalizedDetails) {
          await client.query(
            `INSERT INTO contract_law_impacts (
               law_id, contract_id, risk_level, matched_clause, impact_assessment,
               action_required, addendum_sample, scanned_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)`,
            [
              lawId, item.contractId, item.riskLevel, item.matchedClause || null,
              item.impactAssessment, item.actionRequired || null, item.addendumSample || null,
            ],
          );
          const contract = contractById.get(item.contractId);
          item.contractTitle = contract.title;
          item.partner = contract.partner;
          item.contractType = contract.type;
          item.stage = contract.stage;
        }
      } else {
        await client.query('DELETE FROM contract_law_impacts WHERE law_id = $1', [lawId]);
      }

      const highRiskCount = normalizedDetails.filter((item) => item.riskLevel === 'HIGH').length;
      const mediumRiskCount = normalizedDetails.filter((item) => item.riskLevel === 'MEDIUM').length;
      const impacted = normalizedDetails.filter((item) => item.riskLevel !== 'LOW');
      const impactLevel = highRiskCount ? 'high' : mediumRiskCount ? 'medium' : 'low';
      const actionRequired = [...new Set(impacted.map((item) => item.actionRequired).filter(Boolean))].join('\n');
      const affectedTypes = [...new Set(impacted.map((item) => item.contractType).filter(Boolean))];
      const affectedContractIds = impacted.map((item) => item.contractId);
      const impactAssessment = impacted.length
        ? `WF09 phát hiện ${highRiskCount} hợp đồng rủi ro cao và ${mediumRiskCount} hợp đồng rủi ro vừa. Cần chuyên viên pháp chế rà soát các kết quả chi tiết.`
        : `WF09 đã quét ${normalizedDetails.length} hợp đồng đang hoạt động và chưa phát hiện hợp đồng có rủi ro vừa hoặc cao theo tiêu chí sàng lọc hiện tại.`;

      await client.query(
        `UPDATE laws SET impact_level = $2, action_required = $3,
           affected_contract_types = $4::jsonb, affected_demo_contract_ids = $5::jsonb,
           impact_assessment = $6, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [
          lawId, impactLevel, actionRequired || null, JSON.stringify(affectedTypes),
          JSON.stringify(affectedContractIds), impactAssessment,
        ],
      );
      await writeAuditLog(
        client,
        'WF09',
        'IMPACT_ANALYSIS_COMPLETED',
        'SUCCESS',
        `Đã quét ${normalizedDetails.length} hợp đồng cho văn bản ${lawResult.rows[0].code}.`,
        {
          lawId,
          lawCode: lawResult.rows[0].code,
          totalContractsScanned: normalizedDetails.length,
          affectedContractsCount: impacted.length,
          highRiskCount,
          mediumRiskCount,
        },
        ownerId,
      );
      await client.query('COMMIT');

      const hasHighRisk = highRiskCount > 0;
      res.json({
        status: 'ANALYSIS_COMPLETED',
        summaryRecord: {
          lawId,
          lawCode: lawResult.rows[0].code,
          scannedAt: new Date().toISOString(),
          totalContractsScanned: normalizedDetails.length,
          impactedContractsCount: impacted.length,
          highRiskCount,
          mediumRiskCount,
          overallImpactLevel: highRiskCount ? 'HIGH' : mediumRiskCount ? 'MEDIUM' : 'LOW',
          details: normalizedDetails,
        },
        hasHighRisk,
        highRiskItems: normalizedDetails.filter((item) => item.riskLevel === 'HIGH'),
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }));

  router.put('/api/laws/:id/wf08-summary', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const summary = typeof req.body?.summary === 'string' ? req.body.summary.trim() : '';
    const keyChanges = req.body?.keyChanges;
    const model = typeof req.body?.model === 'string' ? req.body.model.trim().slice(0, 100) : '';
    if (summary.length < 50 || summary.length > 12000) {
      throw new HttpError(400, 'Tóm tắt phải có từ 50 đến 12000 ký tự.', 'INVALID_SUMMARY');
    }
    if (!Array.isArray(keyChanges) || keyChanges.length > 30) {
      throw new HttpError(400, 'Danh sách điểm đáng chú ý không hợp lệ.', 'INVALID_KEY_CHANGES');
    }

    const userId = getScopeUserId(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lawResult = await client.query('SELECT * FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2) FOR UPDATE', [req.params.id, userId]);
      if (!lawResult.rows.length) {
        throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
      }

      const law = lawResult.rows[0];
      const sourceText = String(law.research_content || law.content || '').trim();
      const hasExtracted = ['TAVILY_EXTRACTED', 'EXTRACTED_EXCERPTS'].includes(law.content_status) && sourceText.length >= 100;
      const hasManual = law.source === 'Nhập thủ công' && sourceText.length >= 100;
      if (!hasExtracted && !hasManual) {
        throw new HttpError(
          422,
          'Văn bản chưa có đủ nội dung nguồn (>= 100 ký tự). Hãy thu thập qua WF07 hoặc nhập nội dung rồi thử lại.',
          'TAVILY_SOURCE_CONTENT_REQUIRED',
        );
      }
      const citationSource = cleanLegalText(sourceText, { preserveManualProse: law.source === 'Nhập thủ công' }) || sourceText;
      const validatedChanges = keyChanges.map((item, index) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new HttpError(400, `Điểm đáng chú ý ${index + 1} không hợp lệ.`, 'INVALID_KEY_CHANGE');
        }
        const clause = typeof item.clause === 'string' ? item.clause.trim() : '';
        const change = typeof item.change === 'string' ? item.change.trim() : '';
        const note = typeof item.note === 'string' ? item.note.trim() : '';
        const citation = typeof item.citation === 'string' ? item.citation.trim() : '';
        if (!clause || !change || !citation || citation.length < 10 || citation.length > 1200) {
          throw new HttpError(400, `Điểm đáng chú ý ${index + 1} thiếu căn cứ hoặc trường bắt buộc.`, 'INVALID_KEY_CHANGE');
        }
        if (!isCitationFound(citation, citationSource)) {
          throw new HttpError(422, `Không xác minh được trích dẫn ở điểm đáng chú ý ${index + 1}.`, 'CITATION_NOT_FOUND');
        }
        return { clause, change, note, citation };
      });

      const updated = await client.query(
        `UPDATE laws
         SET summary = $2, key_changes = $3::jsonb, summary_status = 'SUMMARIZED',
             summary_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING *, TO_CHAR(issue_date, 'YYYY-MM-DD') AS issue_date_str,
                   TO_CHAR(effective_date, 'YYYY-MM-DD') AS effective_date_str`,
        [req.params.id, summary, JSON.stringify(validatedChanges)],
      );
      await writeAuditLog(
        client,
        'WF08',
        'SUMMARY_GENERATED',
        'SUCCESS',
        `Đã tạo tóm tắt cho văn bản ${law.code}.`,
        {
          lawId: law.id,
          lawCode: law.code,
          model,
          source: 'WF07_TAVILY_EXTRACTED',
          keyChangeCount: validatedChanges.length,
        },
        law.user_id || userId,
      );
      await client.query('COMMIT');
      res.json(mapLaw(updated.rows[0]));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }));

  router.get('/api/legal-documents', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const q = String(req.query.q || '').trim();
    if (!q) {
      throw new HttpError(400, 'Nhập từ khóa để tìm văn bản.', 'QUERY_REQUIRED');
    }
    const perPage = Math.min(Math.max(Number.parseInt(req.query.per_page, 10) || 3, 1), 20);
    let documents = [];
    let source = 'dulieuphapluat.vn';
    let warning = '';
    try {
      const payload = await fetchLegalApi('legal-documents', { q, per_page: perPage });
      documents = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
      const canFallbackTavily = ['LEGAL_API_NOT_CONFIGURED', 'LEGAL_API_AUTH_FAILED', 'LEGAL_API_UNREACHABLE', 'LEGAL_API_TIMEOUT'].includes(error?.code)
        && Boolean(normalizeProviderKey(process.env.TAVILY_API_KEY, 'TAVILY_API_KEY'));
      if (!canFallbackTavily) throw error;
      try {
        documents = await searchLegalDocumentsViaTavily(q, perPage);
        source = 'tavily-fallback';
        warning = `${error.message} Hệ thống đang tra cứu trực tiếp qua Tavily từ cổng pháp luật chính thức.`;
      } catch (fallbackError) {
        console.warn('WF07 Tavily search fallback failed:', fallbackError?.message || fallbackError);
        const fallbackStatus = fallbackError?.status && fallbackError.status >= 400
          ? fallbackError.status
          : (error.status || 503);
        throw new HttpError(
          fallbackStatus,
          `${error.message} Tra cứu dự phòng qua Tavily thất bại: ${fallbackError?.message || 'Lỗi kết nối.'}`,
          fallbackError?.code || error.code,
        );
      }
    }
    const codes = documents.map((document) => document.code).filter(Boolean);
    const savedCodes = new Set();
    if (codes.length) {
      const saved = await pool.query('SELECT code FROM laws WHERE code = ANY($1::varchar[]) AND ($2::text IS NULL OR user_id = $2)', [codes, userId]);
      for (const row of saved.rows) savedCodes.add(row.code);
    }
    res.json({
      success: true,
      source,
      warning,
      data: documents.map((document) => ({
        ...mapApiDocument(document),
        isStored: savedCodes.has(document.code),
      })),
    });
  }));

  router.get('/api/legal-documents/:id', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const resolvedDoc = await resolveLegalDocumentById(req.params.id);
    const saved = resolvedDoc.code
      ? await pool.query('SELECT 1 FROM laws WHERE code = $1 AND ($2::text IS NULL OR user_id = $2) LIMIT 1', [resolvedDoc.code, userId])
      : { rowCount: 0 };
    res.json({ success: true, data: { ...resolvedDoc, isStored: saved.rowCount > 0 } });
  }));

  router.post('/api/legal-research', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const data = await performLegalResearch({
      code: req.body?.code,
      title: req.body?.title,
      issuer: req.body?.issuer,
      sourceUrl: req.body?.sourceUrl,
    });
    res.json({ success: true, data });
  }));

  router.post('/api/laws/manual', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const manualContent = String(req.body?.content || '').trim();
    const manualInput = {
      ...req.body,
      source: 'Nhập thủ công',
      researchSummary: null,
      researchContent: String(req.body?.researchContent || manualContent).trim() || null,
      researchSources: [],
      contentStatus: 'PREVIEW_ONLY',
    };

    const law = normalizeLaw(manualInput);
    const duplicate = await findDuplicateLaw(pool, userId, law.code);
    if (duplicate.rows.length) throw duplicateLawError(law.code);
    let rows;
    try {
      ({ rows } = await pool.query(
      `INSERT INTO laws (
         id, user_id, code, title, issuer, issue_date, effective_date,
         field, source, source_url, status, summary,
         research_summary, key_changes, research_content,
         research_sources, content_status, content,
         impact_level, action_required, affected_contract_types,
         affected_demo_contract_ids, impact_assessment, api_payload
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
         $12, $13, $14::jsonb, $15, $16::jsonb, $17, $18,
         $19, $20, $21::jsonb, $22::jsonb, $23, $24::jsonb
       )
       RETURNING *, TO_CHAR(issue_date, 'YYYY-MM-DD') AS issue_date_str,
                 TO_CHAR(effective_date, 'YYYY-MM-DD') AS effective_date_str`,
      [
        law.id, userId, law.code, law.title, law.issuer, law.issueDate, law.effectiveDate,
        law.field, law.source, law.sourceUrl, law.status, law.summary,
        law.researchSummary, law.keyChanges, law.researchContent,
        law.researchSources, law.contentStatus, law.content,
        law.impactLevel, law.actionRequired, law.affectedContractTypes,
        law.affectedDemoContractIds, law.impactAssessment, law.apiPayload,
      ],
      ));
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateLawError(law.code);
      throw error;
    }
    await writeAuditLog(pool, 'WF07', 'LAW_CREATED_MANUAL', 'SUCCESS', `Thêm văn bản pháp luật ${rows[0].code}`, {
      lawId: rows[0].id,
      by: req.user.username,
    }, userId);
    res.status(201).json(mapLaw(rows[0]));
  }));

  router.post('/api/laws', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const law = normalizeLaw(req.body);

    const dupCode = await findDuplicateLaw(pool, userId, law.code);
    if (dupCode.rows.length) throw duplicateLawError(law.code);

    const dupId = await pool.query('SELECT id, user_id FROM laws WHERE id = $1 LIMIT 1', [law.id]);
    if (dupId.rows.length) {
      law.id = `${String(law.id).slice(0, 50)}-${randomUUID().slice(0, 8)}`;
    }

    let rows;
    try {
      ({ rows } = await pool.query(
      `INSERT INTO laws (
         id, user_id, code, title, issuer, issue_date, effective_date, field, source, source_url, status,
         summary, research_summary, key_changes, research_content, research_sources, content_status, content,
         impact_level, action_required, affected_contract_types, affected_demo_contract_ids,
         impact_assessment, api_payload
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
         $12, $13, $14::jsonb, $15, $16::jsonb, $17, $18, $19, $20,
         $21::jsonb, $22::jsonb, $23, $24::jsonb
       )
       RETURNING *, TO_CHAR(issue_date, 'YYYY-MM-DD') AS issue_date_str,
                 TO_CHAR(effective_date, 'YYYY-MM-DD') AS effective_date_str`,
      [
        law.id, userId, law.code, law.title, law.issuer, law.issueDate, law.effectiveDate, law.field, law.source,
        law.sourceUrl, law.status, law.summary, law.researchSummary, law.keyChanges, law.researchContent,
        law.researchSources, law.contentStatus, law.content, law.impactLevel, law.actionRequired,
        law.affectedContractTypes, law.affectedDemoContractIds, law.impactAssessment, law.apiPayload,
      ],
      ));
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateLawError(law.code);
      throw error;
    }
    await writeAuditLog(pool, 'WF07', 'LAW_INGESTED', 'SUCCESS', `Thu thập văn bản pháp luật ${rows[0].code}`, {
      lawId: rows[0].id,
      by: req.user.username,
    }, userId);
    res.status(201).json(mapLaw(rows[0]));
  }));

  router.put('/api/laws/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const currentResult = await pool.query(
      `SELECT *, TO_CHAR(issue_date, 'YYYY-MM-DD') AS issue_date_str,
              TO_CHAR(effective_date, 'YYYY-MM-DD') AS effective_date_str
       FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)`,
      [req.params.id, userId],
    );
    if (!currentResult.rows.length) {
      throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
    }

    const currentLaw = mapLaw(currentResult.rows[0]);
    const ownerUserId = currentResult.rows[0].user_id || null;
    const law = normalizeLaw({ ...currentLaw, ...req.body, id: req.params.id });
    const duplicate = await findDuplicateLaw(pool, ownerUserId, law.code, req.params.id);
    if (duplicate.rows.length) throw duplicateLawError(law.code);

    let rows;
    try {
      ({ rows } = await pool.query(
      `UPDATE laws SET
         code = $2, title = $3, issuer = $4, issue_date = $5, effective_date = $6, field = $7,
         source = $8, source_url = $9, status = $10, summary = $11, research_summary = $12,
         key_changes = $13::jsonb, research_content = $14, research_sources = $15::jsonb,
         content_status = $16, content = $17, impact_level = $18, action_required = $19,
         affected_contract_types = $20::jsonb, affected_demo_contract_ids = $21::jsonb,
         impact_assessment = $22, api_payload = $23::jsonb, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *, TO_CHAR(issue_date, 'YYYY-MM-DD') AS issue_date_str,
                 TO_CHAR(effective_date, 'YYYY-MM-DD') AS effective_date_str`,
      [
        law.id, law.code, law.title, law.issuer, law.issueDate, law.effectiveDate, law.field, law.source,
        law.sourceUrl, law.status, law.summary, law.researchSummary, law.keyChanges, law.researchContent,
        law.researchSources, law.contentStatus, law.content, law.impactLevel, law.actionRequired,
        law.affectedContractTypes, law.affectedDemoContractIds, law.impactAssessment, law.apiPayload,
      ],
      ));
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateLawError(law.code);
      throw error;
    }
    res.json(mapLaw(rows[0]));
  }));

  router.delete('/api/laws/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      'DELETE FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2) RETURNING id, user_id',
      [req.params.id, userId],
    );
    if (!rows.length) throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
    await writeAuditLog(pool, 'WF07', 'LAW_DELETED', 'SUCCESS', `Xóa văn bản pháp luật ${req.params.id}`, {
      lawId: req.params.id,
      by: req.user.username,
    }, rows[0].user_id || userId);
    res.status(204).end();
  }));

  return router;
}

module.exports = { createLawsRouter, ingestLawByApiDocId };
