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

const app = express();
const port = Number(process.env.PORT || 3001);

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));

// Health endpoints remain public for container healthchecks & CI smoke checks
app.get('/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  const n8n = await checkN8nHealth();
  res.json({
    ok: true,
    service: 'legalflow-api',
    database: 'postgresql',
    n8n: n8n.online,
  });
}));

app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  const n8n = await checkN8nHealth();
  res.json({
    ok: true,
    service: 'legalflow-api',
    database: 'postgresql',
    n8n: n8n.online,
  });
}));

// Authenticate Bearer sessions or trusted internal n8n calls
app.use(attachAuth);

// Nginx auth_request endpoint for securing proxy paths if exposed
app.get('/api/auth/verify-proxy', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ code: 'AUTH_REQUIRED', message: 'Authentication required' });
  }
  if (!['admin', 'legal', 'finance'].includes(req.user.role)) {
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
    console.error('Unable to start LegalFlow API:', error.message);
    process.exit(1);
  });
}

module.exports = { app, start };
