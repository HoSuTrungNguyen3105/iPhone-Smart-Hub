import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Client-only build: there is no backend/API server. All data stays in the
// browser and AI providers are called directly (keys come from .env).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
});
