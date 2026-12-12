const express = require('express');
const { randomUUID } = require('node:crypto');
const { pool, HttpError, asyncRoute, parseJson, optionalIsoDate, writeAuditLog } = require('../db');
const { requireAuth, requireRole, getScopeUserId } = require('../auth');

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
    issueDate: cleanDateCandidate(input.issueDate, 'Ngày ban hành'),
    effectiveDate: cleanDateCandidate(input.effectiveDate, 'Ngày có hiệu lực'),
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

function requireApiToken() {
  const raw = process.env.LEGAL_API_TOKEN?.trim() || '';
  const token = raw.replace(/^['"]|['"]$/g, '').replace(/^Bearer\s+/i, '').trim();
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
      throw new HttpError(
        502,
        'API văn bản pháp luật từ chối xác thực. Kiểm tra LEGAL_API_TOKEN tại môi trường backend.',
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

function requireTavilyApiKey() {
  const key = (process.env.TAVILY_API_KEY?.trim() || '').replace(/^['"]|['"]$/g, '').trim();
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
    /^trang chủ$/i,
    /^giới thiệu$/i,
    /^tin tức(\s*[-–]\s*sự kiện)?$/i,
    /^hỏi đáp(\s*pháp luật)?$/i,
    /^liên hệ(\s*với chúng tôi)?$/i,
    /^tìm kiếm(\s*nâng cao|\s*văn bản)?$/i,
    /^đăng nhập(\s*tài khoản)?$/i,
    /^đăng ký(\s*tài khoản)?$/i,
    /^chia sẻ(\s*lên|\s*qua)?\s*(facebook|zalo|twitter|linkedin|email)?$/i,
    /^(facebook|zalo|twitter|youtube|rss)$/i,
    /^danh sách các bộ(\s*,\s*cơ quan ngang bộ)?$/i,
    /^cổng thông tin điện tử\b/i,
    /^cơ quan ban hành\s*:?$/i,
    /^(văn bản liên quan|văn bản hết hiệu lực|văn bản cùng loại|tài liệu đính kèm)$/i,
    /^(tải về|tải file đính kèm|tiếng việt|english|xem nhanh|thu gọn|mở rộng|lưu văn bản|theo dõi văn bản)$/i,
    /^(hỗ trợ trực tuyến|bản quyền thuộc về|ghi rõ nguồn|văn phòng chính phủ)$/i,
    /^(\[?(trang chủ|công báo|văn bản|tin tức|liên hệ|đăng nhập|chia sẻ)\]?(\([^)]*\))?\s*[\|•»›-]*\s*)+$/i,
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
    const lawResult = await pool.query('SELECT id FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [req.params.id, userId]);
    if (!lawResult.rows.length) {
      throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
    }
    const [impactResult, scanResult] = await Promise.all([
      pool.query(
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
      ),
      pool.query(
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
      ),
    ]);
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
      if (!['TAVILY_EXTRACTED', 'EXTRACTED_EXCERPTS'].includes(law.content_status)
          || typeof law.research_content !== 'string'
          || law.research_content.trim().length < 300) {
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
    const payload = await fetchLegalApi('legal-documents', { q, per_page: perPage });
    const documents = Array.isArray(payload.data) ? payload.data : [];
    const codes = documents.map((document) => document.code).filter(Boolean);
    const savedCodes = new Set();
    if (codes.length) {
      const saved = await pool.query('SELECT code FROM laws WHERE code = ANY($1::varchar[]) AND ($2::text IS NULL OR user_id = $2)', [codes, userId]);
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

  router.get('/api/legal-documents/:id', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const payload = await fetchLegalApi(`legal-documents/${encodeURIComponent(req.params.id)}`);
    const detail = payload.data || payload.result || payload;
    const document = mapApiDocument(detail);
    const saved = document.code
      ? await pool.query('SELECT 1 FROM laws WHERE code = $1 AND ($2::text IS NULL OR user_id = $2) LIMIT 1', [document.code, userId])
      : { rowCount: 0 };
    res.json({ success: true, data: { ...document, isStored: saved.rowCount > 0 } });
  }));

  router.post('/api/legal-research', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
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
      return { title, url: providerSourceUrl, sourceType: 'API_PROVIDER_PAGE' };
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

  router.post('/api/laws/manual', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const manualInput = {
      ...req.body,
      source: 'Nhập thủ công',
      researchSummary: null,
      researchContent: null,
      researchSources: [],
      contentStatus: 'PREVIEW_ONLY',
    };

    const law = normalizeLaw(manualInput);
    const { rows } = await pool.query(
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
    );
    await writeAuditLog(pool, 'WF07', 'LAW_CREATED_MANUAL', 'SUCCESS', `Thêm văn bản pháp luật ${rows[0].code}`, {
      lawId: rows[0].id,
      by: req.user.username,
    }, userId);
    res.status(201).json(mapLaw(rows[0]));
  }));

  router.post('/api/laws', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const law = normalizeLaw(req.body);

    const dupCode = await pool.query(
      'SELECT id FROM laws WHERE COALESCE(user_id, \'\') = COALESCE($1, \'\') AND code = $2 LIMIT 1',
      [userId || null, law.code],
    );
    if (dupCode.rows.length) {
      throw new HttpError(409, `Văn bản ${law.code} đã tồn tại trong kho dữ liệu.`, 'LAW_ALREADY_EXISTS');
    }

    const dupId = await pool.query('SELECT id, user_id FROM laws WHERE id = $1 LIMIT 1', [law.id]);
    if (dupId.rows.length) {
      law.id = `${String(law.id).slice(0, 50)}-${randomUUID().slice(0, 8)}`;
    }

    const { rows } = await pool.query(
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
    );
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
    const law = normalizeLaw({ ...currentLaw, ...req.body, id: req.params.id });
    const { rows } = await pool.query(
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
    );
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

module.exports = { createLawsRouter };
