import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api-legal': {
        target: 'https://api.dulieuphapluat.vn',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-legal/, '')
      },
      '/api-n8n': {
        target: 'http://127.0.0.1:5678',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-n8n/, '')
      }
    }
  }
});
