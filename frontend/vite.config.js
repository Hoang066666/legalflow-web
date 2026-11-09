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
      }
    }
  }
});
