import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { graphqlDocuments } from './build/graphqlDocuments.ts';

// In development the app and the API share one origin: Vite forwards /graphql and /api to the
// backend. That keeps the refresh cookie (httpOnly, SameSite=Strict, path /graphql) working
// exactly as it will behind one domain in production.
const API = process.env.API_URL ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [graphqlDocuments(fileURLToPath(new URL('./src', import.meta.url))), react(), tailwindcss()],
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
  build: {
    sourcemap: true,
    // Libraries in their own files (Phase 6.4): they change far less often than the app, so a
    // new release only re-downloads the app's own code, and the files load in parallel.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'router', test: /[\\/]node_modules[\\/]react-router[\\/]/ },
            { name: 'apollo', test: /[\\/]node_modules[\\/](@apollo|graphql|rxjs|@wry|optimism|tslib|@graphql-typed-document-node)[\\/]/ },
            { name: 'i18n', test: /[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/ },
            // The generated GraphQL documents (one module, shared by every page; see build/graphqlDocuments.ts).
            { name: 'documents', test: /[\\/]src[\\/]gql[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    css: false,
  },
});
