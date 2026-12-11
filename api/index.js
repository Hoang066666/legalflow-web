const { app } = require('../backend/server');
const { ensureSchema } = require('../backend/src/schema');

let schemaReadyPromise = null;

async function ensureDatabaseReady() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = ensureSchema().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

module.exports = async (req, res) => {
  try {
    await ensureDatabaseReady();
    return app(req, res);
  } catch (err) {
    console.error('Vercel API startup error:', err?.message || err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        code: 'SERVER_INIT_ERROR',
        message: err?.message || 'Không thể khởi tạo kết nối cơ sở dữ liệu.',
      }),
    );
  }
};
