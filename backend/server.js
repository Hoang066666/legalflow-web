require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const express = require('express');
const { pool, HttpError, asyncRoute } = require('./src/db');
const { ensureSchema } = require('./src/schema');
const { attachAuth, createAuthRouter } = require('./src/auth');
const { createContractsRouter } = require('./src/routes/contracts');
const { createStudioRouter } = require('./src/routes/studio');
const { createLawsRouter } = require('./src/routes/laws');
const { createComplianceRouter } = require('./src/routes/compliance');
const { checkN8nHealth, createWorkflowsRouter } = require('./src/routes/workflows');
const { createAssistantRouter } = require('./src/routes/assistant');
const { checkAiHealth, getAiWorkflowMode } = require('./src/aiClient');

const app = express();
const port = Number(process.env.PORT || 3001);
const vercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
];

const rawAllowedOrigins = [
  process.env.CORS_ALLOWED_ORIGINS || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173,http://127.0.0.1:5173'),
  process.env.FRONTEND_URL || '',
  ...vercelOrigins,
].join(',');

const allowedOrigins = new Set(
  rawAllowedOrigins
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
);

app.disable('x-powered-by');
const trustProxy = process.env.TRUST_PROXY?.trim();
app.set(
  'trust proxy',
  !trustProxy ? 1 : trustProxy === 'false' ? false : (Number.isNaN(Number(trustProxy)) ? trustProxy : Number(trustProxy)),
);
app.use((req, res, next) => {
  const origin = req.get('origin')?.replace(/\/+$/, '');
  if (!origin) return next();

  if (!allowedOrigins.has(origin)) {
    return res.status(403).json({ code: 'ORIGIN_NOT_ALLOWED', message: 'Nguồn truy cập web chưa được cho phép.' });
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.use(express.json({ limit: '15mb' }));

async function buildHealthPayload() {
  await pool.query('SELECT 1');
  const [n8n, ai] = await Promise.all([checkN8nHealth(), checkAiHealth()]);
  const automationMode = getAiWorkflowMode();
  return {
    ok: true,
    service: 'legalflow-api',
    database: 'postgresql',
    n8n: n8n.online,
    aiEngine: ai.online,
    aiModelVersion: ai.modelVersion,
    automationMode,
    automationReady: Boolean(n8n.online || (ai.online && automationMode !== 'n8n_only')),
  };
}

// Health endpoints remain public for container healthchecks & CI smoke checks
app.get('/health', asyncRoute(async (_req, res) => {
  res.json(await buildHealthPayload());
}));

app.get('/api/health', asyncRoute(async (_req, res) => {
  res.json(await buildHealthPayload());
}));

// Authenticate Bearer sessions or trusted internal n8n calls
app.use(attachAuth);

// Nginx auth_request endpoint for securing proxy paths if exposed
app.get('/api/auth/verify-proxy', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ code: 'AUTH_REQUIRED', message: 'Authentication required' });
  }
  if (!['admin', 'user'].includes(req.user.role)) {
    return res.status(403).json({ code: 'FORBIDDEN_ROLE', message: 'Insufficient role permissions' });
  }
  return res.status(204).end();
});

app.use(createAuthRouter());
app.use(createContractsRouter());
app.use(createStudioRouter());
app.use(createLawsRouter());
app.use(createComplianceRouter());
app.use(createWorkflowsRouter());
app.use(createAssistantRouter());

// 404 fallback for unknown /api routes
app.use('/api', (_req, _res, next) => {
  next(new HttpError(404, 'Đường dẫn API không tồn tại.', 'API_NOT_FOUND'));
});

// Centralized error handler (including malformed JSON and PostgreSQL constraints)
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ code: 'INVALID_JSON', message: 'Payload JSON không hợp lệ.' });
  }
  if (err.code === '23505') {
    if (String(err.constraint || '').includes('users_username') || String(err.constraint || '').includes('users_email')) {
      return res.status(409).json({
        code: 'ACCOUNT_ALREADY_EXISTS',
        message: 'Tên đăng nhập hoặc email đã được sử dụng.',
      });
    }
    return res.status(409).json({
      code: 'DUPLICATE_RECORD',
      message: 'Bản ghi hoặc mã định danh đã tồn tại trong cơ sở dữ liệu.',
    });
  }
  if (err.code === '23503') {
    return res.status(422).json({
      code: 'FOREIGN_KEY_VIOLATION',
      message: 'Dữ liệu liên kết (hợp đồng, văn bản hoặc tờ khai) không tồn tại hoặc đang được tham chiếu.',
    });
  }
  if (err.code === '22P02' || err.code === '22007') {
    return res.status(400).json({
      code: 'INVALID_DATA_FORMAT',
      message: 'Định dạng dữ liệu hoặc ngày tháng gửi lên không hợp lệ.',
    });
  }

  const status = Number(err.status) || 500;
  if (status >= 500) {
    console.error('API request failed:', err);
  }
  return res.status(status).json({
    code: err.code || 'INTERNAL_ERROR',
    message: status >= 500 && !err.code ? 'Lỗi máy chủ khi xử lý yêu cầu.' : err.message,
  });
});

async function start() {
  await ensureSchema();
  app.listen(port, '0.0.0.0', () => {
    console.log(`LegalFlow API listening on port ${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Unable to start LegalFlow API:', error?.message || error?.code || error);
    process.exit(1);
  });
}

module.exports = { app, start };
