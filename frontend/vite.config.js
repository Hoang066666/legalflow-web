import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const apiTarget = process.env.LEGALFLOW_API_TARGET || 'http://localhost:3001';
const n8nTarget = process.env.LEGALFLOW_N8N_TARGET || 'http://localhost:5678';

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
        configure(proxy) {
          proxy.on('error', (_error, _request, response) => {
            if (response.headersSent) return;
            response.writeHead(503, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({
              code: 'BACKEND_UNAVAILABLE',
              message: 'Không kết nối được LegalFlow API. Hãy khởi động backend và PostgreSQL.',
            }));
          });
        },
      },
      '/n8n-webhook': {
        target: n8nTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/n8n-webhook/, '/webhook'),
        configure(proxy) {
          proxy.on('error', (_error, _request, response) => {
            if (response.headersSent) return;
            response.writeHead(503, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({
              code: 'N8N_UNAVAILABLE',
              message: 'Không kết nối được n8n. Hãy khởi động n8n và kiểm tra workflow WF07/WF08 đã active.',
            }));
          });
        },
      },
      '/api-n8n': {
        target: n8nTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-n8n/, ''),
      },
    },
  },
});
