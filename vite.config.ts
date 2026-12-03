import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dữ liệu nằm ở server (Express + MongoDB). Khi dev, client chạy ở :5173 và
// proxy /api sang server ở :8787. Production: server serve luôn bản build
// của client (dist/) cùng origin nên không cần proxy.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
});
