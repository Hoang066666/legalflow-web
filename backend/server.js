require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const express = require('express');
const { randomUUID } = require('crypto');
const { Pool } = require('pg');

const app = express();
const port = Number(process.env.PORT || 3001);
const apiBaseUrl = (process.env.LEGAL_API_BASE_URL || 'https://api.dulieuphapluat.vn/v1').replace(/\/+$/, '');
const configuredLegalApiTimeoutMs = Number(process.env.LEGAL_API_TIMEOUT_MS);
const legalApiTimeoutMs = Number.isFinite(configuredLegalApiTimeoutMs) && configuredLegalApiTimeoutMs > 0
  ? Math.min(configuredLegalApiTimeoutMs, 120000)
  : 60000;
const databaseConfig = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : {
    host: process.env.PGHOST || process.env.POSTGRES_HOST || 'localhost',
    port: Number(process.env.PGPORT || process.env.POSTGRES_PORT || 5432),
    database: process.env.PGDATABASE || process.env.POSTGRES_DB || 'legalflow',
    user: process.env.PGUSER || process.env.POSTGRES_USER || 'postgres',
    password: process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD,
  };
const pool = new Pool({
  ...databaseConfig,
  ssl: process.env.PGSSLMODE === 'require'
    ? { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false' }
    : undefined,
});

app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function mapLaw(row) {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    issuer: row.issuer || '',
    issueDate: row.issue_date || '',
    effectiveDate: row.effective_date || '',
    field: row.field || '',
    source: row.source || '',
    sourceUrl: row.source_url || '',
    status: row.status || '',
    summary: row.summary || '',
    summaryStatus: row.summary_status || 'NOT_SUMMARIZED',
    summaryUpdatedAt: row.summary_updated_at || null,
    keyChanges: parseJson(row.key_changes, []),
    researchSummary: row.research_summary || '',
    researchContent: row.research_content || '',
    researchSources: parseJson(row.research_sources, []),
    contentStatus: row.content_status || 'PREVIEW_ONLY',
    content: row.content || '',
    impactLevel: row.impact_level || 'medium',
    actionRequired: row.action_required || '',
    affectedContractTypes: parseJson(row.affected_contract_types, []),
    affectedDemoContractIds: parseJson(row.affected_demo_contract_ids, []),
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

  const code = String(input.code || '').trim();
  const title = String(input.title || '').trim();
  if (!code || !title) {
    throw new HttpError(400, 'Số hiệu và tên văn bản là bắt buộc.', 'REQUIRED_FIELDS');
  }

  const jsonArray = (value) => JSON.stringify(Array.isArray(value) ? value : []);
  return {
    id: input.id || `law-${randomUUID()}`,
    code,
    title,
    issuer: input.issuer || null,
    issueDate: input.issueDate || null,
    effectiveDate: input.effectiveDate || null,
    field: input.field || null,
    source: input.source || 'api.dulieuphapluat.vn (WF07)',
    sourceUrl: input.sourceUrl || null,
    status: input.status || 'Chưa xác định',
    summary: input.summary || null,
    researchSummary: input.researchSummary || null,
    keyChanges: JSON.stringify(Array.isArray(input.keyChanges) ? input.keyChanges : []),
    researchContent: input.researchContent || null,
    researchSources: JSON.stringify(Array.isArray(input.researchSources) ? input.researchSources : []),
    contentStatus: input.contentStatus || 'PREVIEW_ONLY',
    content: input.content || null,
    impactLevel: input.impactLevel || 'medium',
    actionRequired: input.actionRequired || null,
    affectedContractTypes: jsonArray(input.affectedContractTypes),
    affectedDemoContractIds: jsonArray(input.affectedDemoContractIds),
    impactAssessment: input.impactAssessment || null,
    apiPayload: input.apiPayload == null ? null : JSON.stringify(input.apiPayload),
  };
}

async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS laws (
      id VARCHAR(64) PRIMARY KEY,
      code VARCHAR(100) NOT NULL UNIQUE,
      title TEXT NOT NULL,
      issuer VARCHAR(255),
      issue_date DATE,
      effective_date DATE,
      field VARCHAR(100),
      source VARCHAR(255),
      source_url TEXT,
      status VARCHAR(100) DEFAULT 'Chưa xác định',
      summary TEXT,
      key_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
      summary_status VARCHAR(30) NOT NULL DEFAULT 'NOT_SUMMARIZED',
      summary_updated_at TIMESTAMPTZ,
      research_summary TEXT,
      research_content TEXT,
      research_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      content_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_ONLY',
      content TEXT,
      impact_level VARCHAR(20) NOT NULL DEFAULT 'medium',
      action_required TEXT,
      affected_contract_types JSONB NOT NULL DEFAULT '[]'::jsonb,
      affected_demo_contract_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      impact_assessment TEXT,
      api_payload JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    ALTER TABLE laws
      ADD COLUMN IF NOT EXISTS source_url TEXT,
      ADD COLUMN IF NOT EXISTS summary_status VARCHAR(30) NOT NULL DEFAULT 'NOT_SUMMARIZED',
      ADD COLUMN IF NOT EXISTS summary_updated_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS research_summary TEXT,
      ADD COLUMN IF NOT EXISTS research_content TEXT,
      ADD COLUMN IF NOT EXISTS research_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS content_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_ONLY',
      ADD COLUMN IF NOT EXISTS impact_level VARCHAR(20) NOT NULL DEFAULT 'medium',
      ADD COLUMN IF NOT EXISTS action_required TEXT,
      ADD COLUMN IF NOT EXISTS affected_contract_types JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS affected_demo_contract_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS impact_assessment TEXT,
      ADD COLUMN IF NOT EXISTS api_payload JSONB
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_audit_logs (
      id BIGSERIAL PRIMARY KEY,
      workflow_code VARCHAR(20) NOT NULL,
      event_type VARCHAR(100) NOT NULL,
      status VARCHAR(50) NOT NULL,
      message TEXT,
      payload JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

function requireApiToken() {
  const token = process.env.LEGAL_API_TOKEN?.trim();
  if (!token) {
    throw new HttpError(
      503,
      'Thiếu LEGAL_API_TOKEN. Hãy lấy token mới từ nhà cung cấp, thêm vào LEGAL_API_TOKEN trong file .env ở thư mục gốc (không gửi token vào chat), rồi chạy: docker compose up -d --force-recreate backend. Không dùng lại token đã chia sẻ trước đây.',
      'LEGAL_API_NOT_CONFIGURED',
    );
  }
  return token;
}

function mapLegalApiNetworkError(error) {
  if (error.name === 'TimeoutError' || error.name === 'AbortError') {
    return new HttpError(
      504,
      `API văn bản pháp luật chưa trả phản hồi trong ${Math.round(legalApiTimeoutMs / 1000)} giây. Nhà cung cấp có thể đã ghi nhận request; tránh bấm tìm kiếm liên tiếp để không phát sinh lượt gọi trùng.`,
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
      throw new HttpError(
        502,
        'API văn bản pháp luật từ chối xác thực. Kiểm tra hoặc thay token tại môi trường backend.',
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
  const asName = (value) => typeof value === 'string' ? value : value?.name || '';
  const content = [doc.content, doc.content_preview, doc.fulltext, doc.full_text, doc.text]
    .find((value) => typeof value === 'string') || '';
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

app.get('/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true, service: 'legalflow-api', database: 'postgresql' });
}));

app.get('/api/laws', asyncRoute(async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM laws ORDER BY created_at DESC, code');
  res.json(rows.map(mapLaw));
}));

app.get('/api/laws/:id', asyncRoute(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM laws WHERE id = $1', [req.params.id]);
  if (!rows.length) throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
  res.json({ success: true, data: mapLaw(rows[0]) });
}));

app.put('/api/laws/:id/wf08-summary', asyncRoute(async (req, res) => {
  const summary = typeof req.body?.summary === 'string' ? req.body.summary.trim() : '';
  const keyChanges = req.body?.keyChanges;
  const model = typeof req.body?.model === 'string' ? req.body.model.trim().slice(0, 100) : '';
  if (summary.length < 50 || summary.length > 12000) {
    throw new HttpError(400, 'Tóm tắt phải có từ 50 đến 12000 ký tự.', 'INVALID_SUMMARY');
  }
  if (!Array.isArray(keyChanges) || keyChanges.length > 30) {
    throw new HttpError(400, 'Danh sách điểm đáng chú ý không hợp lệ.', 'INVALID_KEY_CHANGES');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lawResult = await client.query('SELECT * FROM laws WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!lawResult.rows.length) {
      throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
    }

    const law = lawResult.rows[0];
    if (!['TAVILY_EXTRACTED', 'EXTRACTED_EXCERPTS'].includes(law.content_status) ||
        typeof law.research_content !== 'string' ||
        law.research_content.trim().length < 300) {
      throw new HttpError(
        422,
        'Văn bản chưa có nội dung Tavily từ WF07. Hãy trích xuất và lưu nội dung bằng WF07 trước khi chạy WF08.',
        'TAVILY_SOURCE_CONTENT_REQUIRED',
      );
    }
    const normalizedSource = law.research_content.normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('vi');
    const validatedChanges = keyChanges.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new HttpError(400, `Điểm đáng chú ý ${index + 1} không hợp lệ.`, 'INVALID_KEY_CHANGE');
      }
      const clause = typeof item.clause === 'string' ? item.clause.trim() : '';
      const change = typeof item.change === 'string' ? item.change.trim() : '';
      const note = typeof item.note === 'string' ? item.note.trim() : '';
      const citation = typeof item.citation === 'string' ? item.citation.trim() : '';
      const normalizedCitation = citation.normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('vi');
      if (!clause || !change || !citation || citation.length < 10 || citation.length > 1200) {
        throw new HttpError(400, `Điểm đáng chú ý ${index + 1} thiếu căn cứ hoặc trường bắt buộc.`, 'INVALID_KEY_CHANGE');
      }
      if (!normalizedSource.includes(normalizedCitation)) {
        throw new HttpError(422, `Không xác minh được trích dẫn ở điểm đáng chú ý ${index + 1}.`, 'CITATION_NOT_FOUND');
      }
      return { clause, change, note, citation };
    });

    const updated = await client.query(
      `UPDATE laws
       SET summary = $2, key_changes = $3::jsonb, summary_status = 'SUMMARIZED',
           summary_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [req.params.id, summary, JSON.stringify(validatedChanges)],
    );
    await client.query(
      `INSERT INTO system_audit_logs (workflow_code, event_type, status, message, payload)
       VALUES ('WF08', 'SUMMARY_GENERATED', 'SUCCESS', $1, $2::jsonb)`,
      [
        `Đã tạo tóm tắt cho văn bản ${law.code}.`,
        JSON.stringify({
          lawId: law.id,
          lawCode: law.code,
          model,
          source: 'WF07_TAVILY_EXTRACTED',
          keyChangeCount: validatedChanges.length,
        }),
      ],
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

app.get('/api/legal-documents', asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    throw new HttpError(400, 'Nhập từ khóa để tìm văn bản.', 'QUERY_REQUIRED');
  }
  const perPage = Math.min(Math.max(Number.parseInt(req.query.per_page, 10) || 3, 1), 20);
  const payload = await fetchLegalApi('legal-documents', { q, per_page: perPage });
  const documents = Array.isArray(payload.data) ? payload.data : [];
  const codes = documents.map((document) => document.code).filter(Boolean);
  const savedCodes = new Set();
  if (codes.length) {
    const saved = await pool.query('SELECT code FROM laws WHERE code = ANY($1::varchar[])', [codes]);
    for (const row of saved.rows) savedCodes.add(row.code);
  }
  res.json({
    success: true,
    data: documents.map((document) => ({
      ...mapApiDocument(document),
      isStored: savedCodes.has(document.code),
    })),
  });
}));

app.get('/api/legal-documents/:id', asyncRoute(async (req, res) => {
  const payload = await fetchLegalApi(`legal-documents/${encodeURIComponent(req.params.id)}`);
  const detail = payload.data || payload.result || payload;
  const document = mapApiDocument(detail);
  const saved = document.code
    ? await pool.query('SELECT 1 FROM laws WHERE code = $1 LIMIT 1', [document.code])
    : { rowCount: 0 };
  res.json({ success: true, data: { ...document, isStored: saved.rowCount > 0 } });
}));

const officialLegalDomains = [
  'vbpl.vn',
  'vanban.chinhphu.vn',
  'congbao.chinhphu.vn',
  'moj.gov.vn',
  'quochoi.vn',
];

function requireTavilyApiKey() {
  const key = process.env.TAVILY_API_KEY?.trim();
  if (!key) {
    throw new HttpError(
      503,
      'WF07 chưa được cấu hình TAVILY_API_KEY. Thêm key vào .env ở thư mục gốc rồi khởi động lại backend.',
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
    return url.protocol === 'https:' &&
      url.hostname.toLowerCase() === 'dulieuphapluat.vn' &&
      url.pathname.startsWith('/van-ban/');
  } catch {
    return false;
  }
}

function isResearchSourceUrl(value) {
  return isOfficialLegalUrl(value) || isProviderLegalUrl(value);
}

function canonicalResearchUrl(value) {
  const url = new URL(value);
  url.search = '';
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

function cleanExtractedLegalText(value) {
  const boilerplate = [
    /^image\s*\d+\s*$/i,
    /^cơ sở dữ liệu quốc gia về pháp luật$/i,
    /^đơn vị chủ quản\s*:?$/i,
    /^điện thoại\s*:?/i,
    /^fax\s*:?/i,
    /^địa chỉ\s*:?/i,
    /^số 60 trần phú\b/i,
    /^in bài viết$/i,
    /^các bài viết khác$/i,
  ];
  const lines = String(value || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\bImage\s+\d+\b/gi, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && !boilerplate.some((pattern) => pattern.test(line)));
  const uniqueLines = [];
  const seen = new Set();
  for (const line of lines) {
    const key = line.toLocaleLowerCase('vi');
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueLines.push(line);
  }
  return uniqueLines.join('\n').trim();
}

function limitWords(value, wordLimit) {
  const text = String(value || '').trim();
  const wordMatches = [...text.matchAll(/\S+/g)];
  if (wordMatches.length <= wordLimit) return { text, wordCount: wordMatches.length };
  const end = wordMatches[wordLimit - 1].index + wordMatches[wordLimit - 1][0].length;
  return { text: text.slice(0, end).trim(), wordCount: wordLimit };
}

app.post('/api/legal-research', asyncRoute(async (req, res) => {
  const code = String(req.body?.code || '').trim();
  const title = String(req.body?.title || '').trim();
  const issuer = String(req.body?.issuer || '').trim();
  const providerSourceUrl = String(req.body?.sourceUrl || '').trim();
  if (!code || !title) {
    throw new HttpError(400, 'Số hiệu và tên văn bản là bắt buộc để tra cứu.', 'LEGAL_RESEARCH_FIELDS_REQUIRED');
  }

  if (!normalizeLegalCode(code)) {
    throw new HttpError(400, 'Số hiệu văn bản không hợp lệ để tra cứu.', 'LEGAL_RESEARCH_CODE_INVALID');
  }
  const providedSource = (() => {
    if (!isProviderLegalUrl(providerSourceUrl)) return null;
    const normalizedPath = normalizeLegalCode(new URL(providerSourceUrl).pathname);
    if (!normalizedPath.includes(normalizeLegalCode(code))) return null;
    return {
      title,
      url: providerSourceUrl,
      sourceType: 'API_PROVIDER_PAGE',
    };
  })();
  let candidates = providedSource ? [providedSource] : [];
  if (!candidates.length) {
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
    candidates = (Array.isArray(search.results) ? search.results : [])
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

  if (!candidates.length) {
    throw new HttpError(
      404,
      `Không tìm thấy trang trích xuất phù hợp cho văn bản ${code}.`,
      'OFFICIAL_LEGAL_SOURCE_NOT_FOUND',
    );
  }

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
  const sources = candidates.map((candidate) => {
    const extractedContent = String(extractedByUrl.get(canonicalResearchUrl(candidate.url)) || '').trim();
    const searchContent = String(candidate.rawContent || '').trim();
    const hasExtractedContent = extractedContent.length >= 100;
    const content = cleanExtractedLegalText(
      hasExtractedContent ? extractedContent : searchContent,
    );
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
  if (!sources.length) {
    throw new HttpError(
      422,
      `Tavily không trích xuất được nội dung trang cho ${code}.`,
      'OFFICIAL_SOURCE_CONTENT_UNAVAILABLE',
    );
  }

  const limitedContent = limitWords(sources.map((source) => source.content).join('\n\n'), 5000);
  if (!limitedContent.text) {
    throw new HttpError(422, `Trang ${code} không có nội dung văn bản trích xuất để lưu.`, 'OFFICIAL_SOURCE_CONTENT_UNAVAILABLE');
  }
  res.json({
    success: true,
    data: {
      code,
      title,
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
    },
  });
}));

app.post('/api/laws', asyncRoute(async (req, res) => {
  const law = normalizeLaw(req.body);
  const { rows } = await pool.query(
    `INSERT INTO laws (
       id, code, title, issuer, issue_date, effective_date, field, source, source_url, status,
       summary, research_summary, key_changes, research_content, research_sources, content_status, content,
       impact_level, action_required, affected_contract_types, affected_demo_contract_ids,
       impact_assessment, api_payload
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
       $11, $12, $13::jsonb, $14, $15::jsonb, $16, $17, $18, $19,
       $20::jsonb, $21::jsonb, $22, $23::jsonb
     ) RETURNING *`,
    [
      law.id, law.code, law.title, law.issuer, law.issueDate, law.effectiveDate, law.field, law.source,
      law.sourceUrl, law.status, law.summary, law.researchSummary, law.keyChanges, law.researchContent,
      law.researchSources, law.contentStatus, law.content, law.impactLevel, law.actionRequired,
      law.affectedContractTypes, law.affectedDemoContractIds, law.impactAssessment, law.apiPayload,
    ],
  );
  res.status(201).json(mapLaw(rows[0]));
}));

app.put('/api/laws/:id', asyncRoute(async (req, res) => {
  const law = normalizeLaw({ ...req.body, id: req.params.id });
  const { rows } = await pool.query(
    `UPDATE laws SET
       code = $2, title = $3, issuer = $4, issue_date = $5, effective_date = $6, field = $7,
       source = $8, source_url = $9, status = $10, summary = $11, research_summary = $12,
       key_changes = $13::jsonb, research_content = $14, research_sources = $15::jsonb,
       content_status = $16, content = $17, impact_level = $18, action_required = $19,
       affected_contract_types = $20::jsonb, affected_demo_contract_ids = $21::jsonb,
       impact_assessment = $22, api_payload = $23::jsonb, updated_at = CURRENT_TIMESTAMP
     WHERE id = $1 RETURNING *`,
    [
      law.id, law.code, law.title, law.issuer, law.issueDate, law.effectiveDate, law.field, law.source,
      law.sourceUrl, law.status, law.summary, law.researchSummary, law.keyChanges, law.researchContent,
      law.researchSources, law.contentStatus, law.content, law.impactLevel, law.actionRequired,
      law.affectedContractTypes, law.affectedDemoContractIds, law.impactAssessment, law.apiPayload,
    ],
  );
  if (!rows.length) throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
  res.json(mapLaw(rows[0]));
}));

app.delete('/api/laws/:id', asyncRoute(async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM laws WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
  res.status(204).end();
}));

app.use((err, _req, res, _next) => {
  if (err.code === '23505') {
    res.status(409).json({ code: 'LAW_CODE_EXISTS', message: 'Số hiệu văn bản đã tồn tại trong kho.' });
    return;
  }
  const status = Number(err.status) || 500;
  if (status >= 500) console.error('API request failed:', err.message);
  res.status(status).json({
    code: err.code || 'INTERNAL_ERROR',
    message: status >= 500 && !err.code ? 'Lỗi máy chủ.' : err.message,
  });
});

async function start() {
  await ensureSchema();
  app.listen(port, '0.0.0.0', () => {
    console.log(`LegalFlow API listening on port ${port}`);
  });
}

start().catch((error) => {
  console.error('Unable to start LegalFlow API:', error.message);
  process.exit(1);
});
