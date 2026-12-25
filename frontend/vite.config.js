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

const proxyConfig = {
  '/api-n8n': {
    target: n8nTarget,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api-n8n/, ''),
    configure: proxyError('N8N_UNAVAILABLE', 'Không kết nối được n8n. Hãy kiểm tra workflow đã được active.'),
  },
  '/n8n-webhook': {
    target: n8nTarget,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/n8n-webhook/, '/webhook'),
    configure: proxyError('N8N_UNAVAILABLE', 'Không kết nối được n8n. Hãy kiểm tra workflow đã được active.'),
  },
  '/api': {
    target: apiTarget,
    changeOrigin: true,
    configure: proxyError('API_UNAVAILABLE', 'Không kết nối được Backend API (cổng 3001).'),
  },
};

export default defineConfig({
  plugins: [vue()],
  server: {
    allowedHosts: true,
    proxy: proxyConfig,
  },
  preview: {
    allowedHosts: true,
    proxy: proxyConfig,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('pdfjs-dist')) return 'vendor-pdf';
          if (id.includes('mammoth')) return 'vendor-docx';
          if (id.includes('lucide-vue-next')) return 'vendor-icons';
          if (id.includes('vue')) return 'vendor-vue';
          return 'vendor';
        },
      },
    },
  },
});
