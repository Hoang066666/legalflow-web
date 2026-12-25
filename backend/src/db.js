const { Pool } = require('pg');

function normalizeConnectionString(rawUrl) {
  if (!rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    // pg@8.13.x does not support channel_binding query param added by Neon dashboard URLs
    parsed.searchParams.delete('channel_binding');
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

const rawDatabaseUrl = process.env.DATABASE_URL ? normalizeConnectionString(process.env.DATABASE_URL.trim()) : '';
const shouldUseSsl =
  process.env.PGSSLMODE !== 'disable' &&
  (process.env.PGSSLMODE === 'require' ||
    /[?&]sslmode=(require|verify-ca|verify-full)/i.test(rawDatabaseUrl) ||
    /\.neon\.tech/i.test(rawDatabaseUrl));

const databaseConfig = rawDatabaseUrl
  ? { connectionString: rawDatabaseUrl }
  : {
    host: process.env.PGHOST || process.env.POSTGRES_HOST || '127.0.0.1',
    port: Number(process.env.PGPORT || process.env.POSTGRES_PORT || 5432),
    database: process.env.PGDATABASE || process.env.POSTGRES_DB || 'legalflow',
    user: process.env.PGUSER || process.env.POSTGRES_USER || 'postgres',
    password: process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD,
  };

const pool = new Pool({
  ...databaseConfig,
  max: process.env.VERCEL ? Number(process.env.PG_POOL_MAX || 5) : Number(process.env.PG_POOL_MAX || 20),
  connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 10000),
  keepAlive: true,
  ssl: shouldUseSsl
    ? { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false' }
    : undefined,
});

pool.on('error', (err) => {
  console.error('PostgreSQL pool background error:', err.message);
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

/**
 * Map upstream HTTP error codes so third-party 401/403/404/5xx failures
 * never masquerade as LegalFlow user session 401/403 responses.
 */
function mapUpstreamHttpStatus(statusCode) {
  const code = Number(statusCode);
  if (!Number.isFinite(code) || code < 400) return 502;
  if (code === 504) return 504;
  if (code === 401 || code === 403 || code === 404 || code >= 500) return 502;
  return code;
}

module.exports = {
  pool,
  HttpError,
  asyncRoute,
  parseJson,
  assertIsoDate,
  optionalIsoDate,
  writeAuditLog,
  mapUpstreamHttpStatus,
};
