import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const apiTarget = process.env.LEGALFLOW_API_TARGET || 'http://127.0.0.1:3001';
const n8nTarget = process.env.LEGALFLOW_N8N_TARGET || 'http://localhost:5678';

function proxyError(code, message) {
  return (proxy) => {
    proxy.on('error', (_error, _request, response) => {
      if (typeof response?.writeHead !== 'function' ||
          response.headersSent || response.writableEnded) return;

      response.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ code, message, error: message }));
    });
  };
}

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/n8n-webhook': {
        target: n8nTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/n8n-webhook/, '/webhook'),
        configure: proxyError(
          'N8N_UNAVAILABLE',
          'Không kết nối được n8n. Hãy kiểm tra n8n và workflow WF07/WF08.',
        ),
      },
      '/api-n8n': {
        target: n8nTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-n8n/, ''),
      },
      '/api': {
        target: apiTarget,
        changeOrigin: true,
        configure: proxyError(
          'BACKEND_UNAVAILABLE',
          'Không kết nối được LegalFlow API. Hãy kiểm tra backend và PostgreSQL.',
        ),
      },
    },
  },
});
