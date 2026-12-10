const { Pool } = require('pg');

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
  connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 5000),
  ssl: process.env.PGSSLMODE === 'require'
    ? { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false' }
    : undefined,
});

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

function assertIsoDate(value, fieldLabel = 'Ngày') {
  const cleanDate = typeof value === 'string' ? value.trim() : '';
  const parsedDate = cleanDate ? new Date(`${cleanDate}T00:00:00Z`) : null;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) ||
    !parsedDate ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== cleanDate
  ) {
    throw new HttpError(400, `${fieldLabel} không hợp lệ (định dạng YYYY-MM-DD).`, 'INVALID_DATE');
  }
  return cleanDate;
}

function optionalIsoDate(value, fieldLabel = 'Ngày') {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  return assertIsoDate(String(value), fieldLabel);
}

async function writeAuditLog(clientOrPool, workflowCode, eventType, status, message, payload = {}, userId = null) {
  try {
    const resolvedUserId = userId || payload?.userId || null;
    await clientOrPool.query(
      `INSERT INTO system_audit_logs (user_id, workflow_code, event_type, status, message, payload)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        resolvedUserId ? String(resolvedUserId).slice(0, 64) : null,
        String(workflowCode || 'SYSTEM').slice(0, 20),
        String(eventType || 'EVENT').slice(0, 100),
        String(status || 'SUCCESS').slice(0, 50),
        String(message || ''),
        JSON.stringify(payload || {}),
      ],
    );
  } catch (err) {
    console.warn('Audit log write skipped:', err.message);
  }
}

module.exports = {
  pool,
  HttpError,
  asyncRoute,
  parseJson,
  assertIsoDate,
  optionalIsoDate,
  writeAuditLog,
};
