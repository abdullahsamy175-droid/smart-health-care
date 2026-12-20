import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// In development the app and the API share one origin: Vite forwards /graphql and /api to the
// backend. That keeps the refresh cookie (httpOnly, SameSite=Strict, path /graphql) working
// exactly as it will behind one domain in production.
const API = process.env.API_URL ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The end-to-end tests run a second dev server beside `npm run dev`, with its own cache.
  cacheDir: process.env.VITE_CACHE_DIR ?? 'node_modules/.vite',
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/graphql': { target: API, changeOrigin: false },
      '/api': { target: API, changeOrigin: false },
    },
  },
  build: { sourcemap: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    css: false,
  },
});
