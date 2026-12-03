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

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contracts (
      id VARCHAR(64) PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      partner VARCHAR(255) NOT NULL,
      type VARCHAR(100) NOT NULL,
      stage VARCHAR(50) NOT NULL DEFAULT 'draft',
      start_date DATE,
      end_date DATE,
      content TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_clauses (
      id BIGSERIAL PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      clause_number VARCHAR(50),
      clause_title VARCHAR(255) NOT NULL,
      clause_content TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_law_impacts (
      id BIGSERIAL PRIMARY KEY,
      law_id VARCHAR(64) NOT NULL REFERENCES laws(id) ON DELETE CASCADE,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      risk_level VARCHAR(20) NOT NULL CHECK (risk_level IN ('HIGH', 'MEDIUM', 'LOW')),
      matched_clause VARCHAR(255),
      impact_assessment TEXT NOT NULL,
      action_required TEXT,
      addendum_sample TEXT,
      status VARCHAR(50) NOT NULL DEFAULT 'PENDING_REVIEW',
      scanned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT unique_law_contract UNIQUE (law_id, contract_id)
    )
  `);
  await pool.query(`
    ALTER TABLE contract_law_impacts
      ADD COLUMN IF NOT EXISTS addendum_sample TEXT
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_compliance_checks (
      id SERIAL PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      criteria_id VARCHAR(50) NOT NULL,
      category VARCHAR(50) NOT NULL,
      title VARCHAR(255) NOT NULL,
      status VARCHAR(50) NOT NULL CHECK (status IN ('pass', 'warning', 'fail', 'pending')),
      evidence TEXT,
      law_reference VARCHAR(255),
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT unique_contract_criteria UNIQUE (contract_id, criteria_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_obligations (
      id SERIAL PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      type VARCHAR(50) NOT NULL CHECK (type IN ('payment', 'deliverable', 'renewal', 'warranty', 'compliance')),
      title VARCHAR(255) NOT NULL,
      due_date DATE NOT NULL,
      responsible_party VARCHAR(50) DEFAULT 'internal',
      responsible_party_name VARCHAR(255),
      amount VARCHAR(100),
      clause_ref VARCHAR(255),
      urgency VARCHAR(50) DEFAULT 'upcoming',
      status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
      completed_at DATE,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT unique_contract_obligation UNIQUE (contract_id, title)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_alerts (
      id SERIAL PRIMARY KEY,
      alert_id VARCHAR(64) UNIQUE NOT NULL,
      contract_id VARCHAR(64) REFERENCES contracts(id) ON DELETE CASCADE,
      source VARCHAR(50) NOT NULL,
      severity VARCHAR(20) NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
      title VARCHAR(255) NOT NULL,
      financial_risk TEXT,
      legal_basis TEXT,
      recommendation TEXT,
      assigned_to VARCHAR(100),
      status VARCHAR(50) DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved')),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_templates (
      id VARCHAR(100) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      contract_type VARCHAR(100) NOT NULL,
      template_content TEXT NOT NULL,
      version VARCHAR(20) DEFAULT '1.0',
      status VARCHAR(50) DEFAULT 'APPROVED',
      placeholders JSONB DEFAULT '["partyA", "partyB", "scope", "contractValue", "paymentTerms", "startDate", "endDate"]'::jsonb,
      required_fields JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_drafts (
      id VARCHAR(100) PRIMARY KEY,
      template_id VARCHAR(100),
      contract_type VARCHAR(100) NOT NULL,
      title VARCHAR(255),
      party_a VARCHAR(255),
      party_b VARCHAR(255),
      start_date DATE,
      end_date DATE,
      contract_value NUMERIC,
      currency VARCHAR(10),
      preview_content TEXT NOT NULL,
      input_data JSONB,
      status VARCHAR(50) DEFAULT 'DRAFT',
      created_by VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_summaries (
      id VARCHAR(100) PRIMARY KEY,
      contract_id VARCHAR(100),
      contract_type VARCHAR(100),
      summary TEXT NOT NULL,
      key_points JSONB,
      classification VARCHAR(150),
      tags JSONB,
      risk_level VARCHAR(30) DEFAULT 'LOW',
      model_name VARCHAR(50),
      created_by VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_comparisons (
      id VARCHAR(100) PRIMARY KEY,
      contract_id_v1 VARCHAR(100),
      contract_id_v2 VARCHAR(100),
      summary_changes TEXT NOT NULL,
      added_clauses JSONB,
      removed_clauses JSONB,
      modified_clauses JSONB,
      risk_impact VARCHAR(30) DEFAULT 'LOW',
      diff_stats JSONB,
      model_name VARCHAR(50),
      created_by VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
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

app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true, service: 'legalflow-api', database: 'postgresql' });
}));

app.get('/api/contracts', asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT id, title, partner, type, stage,
            TO_CHAR(start_date, 'YYYY-MM-DD') AS start,
            TO_CHAR(end_date, 'YYYY-MM-DD') AS end,
            content, created_at, updated_at
     FROM contracts
     ORDER BY created_at DESC`
  );
  res.json(rows);
}));

app.post('/api/contracts', asyncRoute(async (req, res) => {
  const { id: reqId, title, partner, type, content, stage, start, end } = req.body ?? {};
  const fields = [[title, 255], [partner, 255], [type, 100]];

  if (
    fields.some(([value, max]) =>
      typeof value !== 'string' ||
      !value.trim() ||
      value.includes('\0') ||
      Array.from(value.trim()).length > max
    ) ||
    typeof content !== 'string' ||
    !content.trim() ||
    content.includes('\0') ||
    Buffer.byteLength(content, 'utf8') > 10 * 1024 * 1024
  ) {
    return res.status(400).json({
      error: 'Tiêu đề, đối tác, loại hợp đồng hoặc nội dung không hợp lệ.'
    });
  }

  const id = (typeof reqId === 'string' && reqId.trim()) ? reqId.trim() : randomUUID();
  const contractStage = (typeof stage === 'string' && stage.trim()) ? stage.trim() : 'draft';
  const startDate = (typeof start === 'string' && start.trim()) ? start.trim() : null;
  const endDate = (typeof end === 'string' && end.trim()) ? end.trim() : null;

  const { rows } = await pool.query(
    `INSERT INTO contracts (id, title, partner, type, stage, start_date, end_date, content)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (id) DO UPDATE
     SET title = EXCLUDED.title,
         partner = EXCLUDED.partner,
         type = EXCLUDED.type,
         stage = EXCLUDED.stage,
         start_date = COALESCE(EXCLUDED.start_date, contracts.start_date),
         end_date = COALESCE(EXCLUDED.end_date, contracts.end_date),
         content = EXCLUDED.content,
         updated_at = CURRENT_TIMESTAMP
     RETURNING id, title, partner, type, stage,
               TO_CHAR(start_date, 'YYYY-MM-DD') AS start,
               TO_CHAR(end_date, 'YYYY-MM-DD') AS end,
               content`,
    [id, title.trim(), partner.trim(), type.trim(), contractStage, startDate, endDate, content]
  );
  res.status(201).json(rows[0] || { id });
}));

app.get('/api/contracts/:id', asyncRoute(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, title, partner, type, stage,
            TO_CHAR(start_date, 'YYYY-MM-DD') AS start,
            TO_CHAR(end_date, 'YYYY-MM-DD') AS end,
            content, created_at, updated_at
     FROM contracts WHERE id = $1`,
    [req.params.id]
  );

  if (!rows.length) {
    return res.status(404).json({ error: 'Không tìm thấy hợp đồng.' });
  }

  res.json(rows[0]);
}));

app.delete('/api/contracts/:id', asyncRoute(async (req, res) => {
  const { rowCount } = await pool.query(
    'DELETE FROM contracts WHERE id = $1',
    [req.params.id]
  );
  if (!rowCount) {
    return res.status(404).json({ error: 'Không tìm thấy hợp đồng.' });
  }
  res.json({ ok: true });
}));

// ==========================================
// WF10: Kiểm tra tuân thủ (Compliance Checks)
// ==========================================
app.get('/api/compliance/:contractId', asyncRoute(async (req, res) => {
  const { contractId } = req.params;
  const { rows } = await pool.query(
    `SELECT criteria_id, category, title, status, evidence, law_reference, notes, created_at
     FROM contract_compliance_checks
     WHERE contract_id = $1
     ORDER BY criteria_id`,
    [contractId]
  );

  const evaluations = {};
  for (const r of rows) {
    evaluations[r.criteria_id] = {
      status: r.status,
      evidence: r.evidence || '',
      title: r.title,
      category: r.category,
      lawReference: r.law_reference,
      notes: r.notes
    };
  }

  res.json({
    contractId,
    count: rows.length,
    evaluations
  });
}));

app.post('/api/compliance/:contractId', asyncRoute(async (req, res) => {
  const { contractId } = req.params;
  const { evaluations = {}, criteria = [] } = req.body ?? {};

  if (!contractId || typeof evaluations !== 'object') {
    return res.status(400).json({ error: 'Dữ liệu đánh giá tuân thủ không hợp lệ.' });
  }

  const entries = Object.entries(evaluations);
  if (!entries.length) {
    return res.json({ ok: true, savedCount: 0 });
  }

  const critMap = {};
  if (Array.isArray(criteria)) {
    criteria.forEach(c => { if (c && c.id) critMap[c.id] = c; });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [critId, val] of entries) {
      const status = typeof val === 'object' ? (val.status || 'pending') : 'pending';
      const evidence = typeof val === 'object' ? (val.evidence || '') : String(val || '');
      const critInfo = critMap[critId] || {};
      const title = val?.title || critInfo.title || `Tiêu chí ${critId}`;
      const category = val?.category || critInfo.categoryId || 'general';
      const lawRef = val?.lawReference || critInfo.lawReference || '';

      await client.query(
        `INSERT INTO contract_compliance_checks (contract_id, criteria_id, category, title, status, evidence, law_reference, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (contract_id, criteria_id) DO UPDATE
         SET status = EXCLUDED.status,
             evidence = EXCLUDED.evidence,
             title = COALESCE(NULLIF(EXCLUDED.title, ''), contract_compliance_checks.title),
             category = COALESCE(NULLIF(EXCLUDED.category, ''), contract_compliance_checks.category),
             law_reference = COALESCE(NULLIF(EXCLUDED.law_reference, ''), contract_compliance_checks.law_reference)`,
        [contractId, critId, category, title, status, evidence, lawRef, 'Cập nhật từ LegalFlow UI']
      );
    }
    await client.query('COMMIT');
    res.json({ ok: true, savedCount: entries.length });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// ==========================================
// WF11: Thời hạn & Nghĩa vụ (Contract Obligations)
// ==========================================
app.get('/api/obligations', asyncRoute(async (req, res) => {
  const contractId = req.query.contractId;
  let query = `
    SELECT o.id, o.contract_id AS "contractId", c.title AS "contractTitle", c.partner,
           o.type, o.title, TO_CHAR(o.due_date, 'YYYY-MM-DD') AS "dueDate",
           o.responsible_party AS "responsibleParty", o.responsible_party_name AS "responsiblePartyName",
           o.clause_ref AS "clauseRef", o.amount, o.status,
           TO_CHAR(o.completed_at, 'YYYY-MM-DD') AS "completedAt",
           o.urgency, o.notes, o.created_at AS "createdAt"
    FROM contract_obligations o
    LEFT JOIN contracts c ON o.contract_id = c.id
  `;
  const params = [];
  if (contractId) {
    query += ' WHERE o.contract_id = $1';
    params.push(contractId);
  }
  query += ' ORDER BY o.due_date ASC, o.id DESC';

  const { rows } = await pool.query(query, params);
  res.json(rows);
}));

app.post('/api/obligations', asyncRoute(async (req, res) => {
  const {
    contractId, type, title, dueDate, responsibleParty,
    responsiblePartyName, clauseRef, amount, notes
  } = req.body ?? {};

  if (!contractId || !title?.trim() || !dueDate) {
    return res.status(400).json({ error: 'Thiếu thông tin hợp đồng, tiêu đề hoặc ngày đến hạn.' });
  }

  const validTypes = ['payment', 'deliverable', 'renewal', 'warranty', 'compliance'];
  const oblType = validTypes.includes(type) ? type : 'payment';
  const party = ['internal', 'partner'].includes(responsibleParty) ? responsibleParty : 'internal';

  const { rows } = await pool.query(
    `INSERT INTO contract_obligations (
       contract_id, type, title, due_date, responsible_party,
       responsible_party_name, clause_ref, amount, notes, status
     )
     VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, 'pending')
     ON CONFLICT (contract_id, title) DO UPDATE
     SET type = EXCLUDED.type,
         due_date = EXCLUDED.due_date,
         responsible_party = EXCLUDED.responsible_party,
         responsible_party_name = EXCLUDED.responsible_party_name,
         clause_ref = EXCLUDED.clause_ref,
         amount = EXCLUDED.amount,
         notes = EXCLUDED.notes
     RETURNING id, contract_id AS "contractId", type, title,
               TO_CHAR(due_date, 'YYYY-MM-DD') AS "dueDate",
               responsible_party AS "responsibleParty",
               responsible_party_name AS "responsiblePartyName",
               clause_ref AS "clauseRef", amount, status, notes`,
    [
      contractId, oblType, title.trim(), dueDate, party,
      responsiblePartyName?.trim() || '', clauseRef?.trim() || '',
      amount?.trim() || null, notes?.trim() || ''
    ]
  );

  res.status(201).json(rows[0]);
}));

app.patch('/api/obligations/:id', asyncRoute(async (req, res) => {
  const { id } = req.params;
  const { status, completedAt, notes, dueDate, urgency } = req.body ?? {};

  const isNumeric = /^\d+$/.test(String(id));
  const updates = [];
  const params = [isNumeric ? parseInt(id, 10) : String(id)];

  if (status && ['pending', 'completed'].includes(status)) {
    params.push(status);
    updates.push(`status = $${params.length}`);
    if (status === 'completed') {
      params.push(completedAt || new Date().toISOString().slice(0, 10));
      updates.push(`completed_at = $${params.length}::date`);
    } else {
      updates.push(`completed_at = NULL`);
    }
  }

  if (dueDate !== undefined) {
    const cleanDate = typeof dueDate === 'string' ? dueDate.trim() : '';
    const parsedDate = cleanDate ? new Date(`${cleanDate}T00:00:00Z`) : null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || !parsedDate || Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'Ngày đến hạn không hợp lệ (định dạng YYYY-MM-DD).' });
    }
    params.push(cleanDate);
    updates.push(`due_date = $${params.length}::date`);
  }

  if (typeof urgency === 'string' && ['overdue', 'due_today', 'due_soon', 'upcoming', 'normal', 'completed'].includes(urgency)) {
    params.push(urgency);
    updates.push(`urgency = $${params.length}`);
  }

  if (typeof notes === 'string') {
    params.push(notes);
    updates.push(`notes = $${params.length}`);
  }

  if (!updates.length) {
    return res.status(400).json({ error: 'Không có trường dữ liệu nào cần cập nhật.' });
  }

  const idCondition = isNumeric ? 'id = $1' : 'title = $1';
  const { rows } = await pool.query(
    `UPDATE contract_obligations
     SET ${updates.join(', ')}
     WHERE ${idCondition}
     RETURNING id, contract_id AS "contractId", type, title,
               TO_CHAR(due_date, 'YYYY-MM-DD') AS "dueDate",
               urgency, status, TO_CHAR(completed_at, 'YYYY-MM-DD') AS "completedAt", notes`,
    params
  );

  if (!rows.length) {
    return res.status(404).json({ error: 'Không tìm thấy mốc nghĩa vụ.' });
  }

  res.json(rows[0]);
}));

app.delete('/api/obligations/:id', asyncRoute(async (req, res) => {
  const { id } = req.params;
  const isNumeric = /^\d+$/.test(String(id));
  const { rowCount } = await pool.query(
    isNumeric
      ? 'DELETE FROM contract_obligations WHERE id = $1'
      : 'DELETE FROM contract_obligations WHERE title = $1',
    [isNumeric ? parseInt(id, 10) : String(id)]
  );
  if (!rowCount) {
    return res.status(404).json({ error: 'Không tìm thấy nghĩa vụ cần xóa.' });
  }
  res.json({ ok: true });
}));

// ==========================================
// WF12: Cảnh báo & Báo cáo (Contract Alerts)
// ==========================================
app.get('/api/alerts', asyncRoute(async (req, res) => {
  const contractId = req.query.contractId;
  let query = `
    SELECT a.id, a.alert_id AS "alertId", a.contract_id AS "contractId",
           c.title AS "contractTitle", c.partner,
           a.source, a.severity, a.title,
           a.financial_risk AS "financialRisk", a.legal_basis AS "legalBasis",
           a.recommendation, a.assigned_to AS "assignedTo",
           a.status, TO_CHAR(a.created_at, 'YYYY-MM-DD HH24:MI') AS "createdAt"
    FROM contract_alerts a
    LEFT JOIN contracts c ON a.contract_id = c.id
  `;
  const params = [];
  if (contractId) {
    query += ' WHERE a.contract_id = $1';
    params.push(contractId);
  }
  query += ' ORDER BY a.created_at DESC, a.id DESC';

  const { rows } = await pool.query(query, params);
  res.json(rows);
}));

app.post('/api/alerts', asyncRoute(async (req, res) => {
  const {
    alertId, contractId, source, severity, title,
    financialRisk, legalBasis, recommendation, assignedTo, status
  } = req.body ?? {};

  if (!title?.trim()) {
    return res.status(400).json({ error: 'Thiếu tiêu đề cảnh báo.' });
  }

  const idCode = alertId?.trim() || `ALT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  const sev = ['critical', 'warning', 'info'].includes(severity) ? severity : 'warning';
  const stat = ['new', 'in_progress', 'resolved'].includes(status) ? status : 'new';
  const src = source?.trim() || 'compliance';

  const { rows } = await pool.query(
    `INSERT INTO contract_alerts (
       alert_id, contract_id, source, severity, title,
       financial_risk, legal_basis, recommendation, assigned_to, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (alert_id) DO UPDATE
     SET severity = EXCLUDED.severity,
         title = EXCLUDED.title,
         financial_risk = EXCLUDED.financial_risk,
         legal_basis = EXCLUDED.legal_basis,
         recommendation = EXCLUDED.recommendation,
         assigned_to = EXCLUDED.assigned_to,
         status = EXCLUDED.status
     RETURNING id, alert_id AS "alertId", contract_id AS "contractId",
               source, severity, title, financial_risk AS "financialRisk",
               legal_basis AS "legalBasis", recommendation, assigned_to AS "assignedTo",
               status, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI') AS "createdAt"`,
    [
      idCode, contractId || null, src, sev, title.trim(),
      financialRisk?.trim() || '', legalBasis?.trim() || '',
      recommendation?.trim() || '', assignedTo?.trim() || 'Phòng Pháp chế & Tuân thủ', stat
    ]
  );

  res.status(201).json(rows[0]);
}));

app.patch('/api/alerts/:id', asyncRoute(async (req, res) => {
  const { id } = req.params;
  const { status, assignedTo, recommendation } = req.body ?? {};

  const isNumeric = /^\d+$/.test(String(id));
  const updates = [];
  const params = [isNumeric ? parseInt(id, 10) : String(id)];

  if (status && ['new', 'in_progress', 'resolved'].includes(status)) {
    params.push(status);
    updates.push(`status = $${params.length}`);
  }
  if (typeof assignedTo === 'string') {
    params.push(assignedTo.trim());
    updates.push(`assigned_to = $${params.length}`);
  }
  if (typeof recommendation === 'string') {
    params.push(recommendation.trim());
    updates.push(`recommendation = $${params.length}`);
  }

  if (!updates.length) {
    return res.status(400).json({ error: 'Không có thông tin cần cập nhật.' });
  }

  const idCondition = isNumeric ? '(id = $1 OR alert_id = $1::text)' : 'alert_id = $1';
  const { rows } = await pool.query(
    `UPDATE contract_alerts
     SET ${updates.join(', ')}
     WHERE ${idCondition}
     RETURNING id, alert_id AS "alertId", contract_id AS "contractId",
               source, severity, title, status, assigned_to AS "assignedTo"`,
    params
  );

  if (!rows.length) {
    return res.status(404).json({ error: 'Không tìm thấy cảnh báo.' });
  }

  res.json(rows[0]);
}));

app.delete('/api/alerts/:id', asyncRoute(async (req, res) => {
  const { id } = req.params;
  const isNumeric = /^\d+$/.test(String(id));
  const { rowCount } = await pool.query(
    isNumeric
      ? 'DELETE FROM contract_alerts WHERE id = $1 OR alert_id = $1::text'
      : 'DELETE FROM contract_alerts WHERE alert_id = $1',
    [isNumeric ? parseInt(id, 10) : String(id)]
  );
  if (!rowCount) {
    return res.status(404).json({ error: 'Không tìm thấy cảnh báo cần xóa.' });
  }
  res.json({ ok: true });
}));

app.get('/api/audit-logs', asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT id, workflow_code AS "workflowCode", event_type AS "eventType", status,
            message, TO_CHAR(created_at, 'HH24:MI') AS "time"
     FROM system_audit_logs
     ORDER BY id DESC
     LIMIT 8`
  );
  res.json(rows);
}));


app.get('/api/laws', asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT l.*,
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
     ORDER BY l.created_at DESC, l.code`,
  );
  res.json(rows.map(mapLaw));
}));

app.get('/api/laws/:id', asyncRoute(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM laws WHERE id = $1', [req.params.id]);
  if (!rows.length) throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
  res.json({ success: true, data: mapLaw(rows[0]) });
}));

app.get('/api/wf09/scan-context', asyncRoute(async (req, res) => {
  const lawId = String(req.query.lawId || '').trim();
  if (!lawId) {
    throw new HttpError(400, 'Thiếu lawId để quét tác động hợp đồng.', 'LAW_ID_REQUIRED');
  }

  const lawResult = await pool.query(
    `SELECT id, code, title, field, effective_date, summary, key_changes
     FROM laws WHERE id = $1`,
    [lawId],
  );
  if (!lawResult.rows.length) {
    throw new HttpError(404, 'Không tìm thấy văn bản pháp luật cần quét.', 'LAW_NOT_FOUND');
  }

  const contractResult = await pool.query(
    `SELECT c.id, c.title, c.partner, c.type, c.stage,
            c.start_date AS start, c.end_date AS "end", c.content,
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
     GROUP BY c.id
     ORDER BY c.updated_at DESC, c.id`,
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

app.get('/api/laws/:id/wf09-impacts', asyncRoute(async (req, res) => {
  const lawResult = await pool.query('SELECT id FROM laws WHERE id = $1', [req.params.id]);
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
       ORDER BY CASE i.risk_level WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END,
                c.title`,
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

app.get('/api/wf09/impact-summary', asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT
       COUNT(DISTINCT contract_id) FILTER (WHERE risk_level IN ('HIGH', 'MEDIUM'))::int
         AS "affectedContractCount",
       COUNT(DISTINCT contract_id) FILTER (WHERE risk_level = 'HIGH')::int
         AS "highRiskContractCount",
       COUNT(DISTINCT law_id)::int AS "scannedLawCount",
       MAX(scanned_at) AS "latestScanAt"
     FROM contract_law_impacts`,
  );
  res.json({ success: true, data: rows[0] });
}));

app.post('/api/wf09/impact-results', asyncRoute(async (req, res) => {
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
    if (contractId.length > 64 || impactAssessment.length > 10000 ||
        actionRequired.length > 10000 || addendumSample.length > 10000) {
      throw new HttpError(400, `Kết quả hợp đồng ${index + 1} vượt giới hạn dữ liệu.`, 'IMPACT_RESULT_TOO_LARGE');
    }
    return { contractId, riskLevel, matchedClause, impactAssessment, actionRequired, addendumSample };
  });
  const contractIds = normalizedDetails.map((item) => item.contractId);
  if (new Set(contractIds).size !== contractIds.length) {
    throw new HttpError(400, 'Danh sách kết quả WF09 có hợp đồng trùng lặp.', 'DUPLICATE_IMPACT_CONTRACT');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lawResult = await client.query('SELECT id, code FROM laws WHERE id = $1 FOR UPDATE', [lawId]);
    if (!lawResult.rows.length) {
      throw new HttpError(404, 'Không tìm thấy văn bản pháp luật cần lưu kết quả.', 'LAW_NOT_FOUND');
    }
    if (contractIds.length) {
      const contractResult = await client.query(
        `SELECT id, title, partner, type, stage
         FROM contracts WHERE id = ANY($1::varchar[])`,
        [contractIds],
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
    await client.query(
      `INSERT INTO system_audit_logs (workflow_code, event_type, status, message, payload)
       VALUES ('WF09', 'IMPACT_ANALYSIS_COMPLETED', 'SUCCESS', $1, $2::jsonb)`,
      [
        `Đã quét ${normalizedDetails.length} hợp đồng cho văn bản ${lawResult.rows[0].code}.`,
        JSON.stringify({
          lawId,
          lawCode: lawResult.rows[0].code,
          totalContractsScanned: normalizedDetails.length,
          affectedContractsCount: impacted.length,
          highRiskCount,
          mediumRiskCount,
        }),
      ],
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


// ============================================================
// TẠO VĂN BẢN PHÁP LUẬT THỦ CÔNG
// POST /api/laws/manual
// content và research_content được lưu độc lập.
// ============================================================

app.post('/api/laws/manual', asyncRoute(async (req, res) => {
  const manualInput = {
    ...req.body,

    // Xác định nguồn tạo dữ liệu
    source: 'Nhập thủ công',

    // Không giả mạo dữ liệu trích xuất WF07
    researchSummary: null,
    researchContent: null,
    researchSources: [],

    // Nội dung nhập tay chưa được xác minh tự động
    contentStatus: 'PREVIEW_ONLY',
  };

  const law = normalizeLaw(manualInput);

  const { rows } = await pool.query(
    `INSERT INTO laws (
       id, code, title, issuer, issue_date, effective_date,
       field, source, source_url, status, summary,
       research_summary, key_changes, research_content,
       research_sources, content_status, content,
       impact_level, action_required, affected_contract_types,
       affected_demo_contract_ids, impact_assessment, api_payload
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
       $11, $12, $13::jsonb, $14, $15::jsonb, $16, $17,
       $18, $19, $20::jsonb, $21::jsonb, $22, $23::jsonb
     )
     RETURNING *`,
    [
      law.id,
      law.code,
      law.title,
      law.issuer,
      law.issueDate,
      law.effectiveDate,
      law.field,
      law.source,
      law.sourceUrl,
      law.status,
      law.summary,
      law.researchSummary,
      law.keyChanges,
      law.researchContent,
      law.researchSources,
      law.contentStatus,
      law.content,
      law.impactLevel,
      law.actionRequired,
      law.affectedContractTypes,
      law.affectedDemoContractIds,
      law.impactAssessment,
      law.apiPayload,
    ],
  );

  console.log(
    `[MANUAL LAW] Created ${rows[0].code}, content length: ${rows[0].content?.length || 0}`
  );

  res.status(201).json(mapLaw(rows[0]));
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
  // Lấy bản ghi hiện tại trước khi cập nhật để tránh mất dữ liệu.
  const currentResult = await pool.query(
    'SELECT * FROM laws WHERE id = $1',
    [req.params.id]
  );

  if (!currentResult.rows.length) {
    throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
  }

  const currentLaw = mapLaw(currentResult.rows[0]);

  // Dữ liệu mới ghi đè trường được gửi lên.
  // Các trường không được gửi sẽ giữ nguyên giá trị cũ.
  const law = normalizeLaw({
    ...currentLaw,
    ...req.body,
    id: req.params.id,
  });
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
