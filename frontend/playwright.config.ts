import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (e2e/*.e2e.ts) against the real backend and a freshly seeded database.
 *
 *   npm run e2e
 *
 * Starts its own backend (port 4100, database smart_healthcare_e2e_test, reset and seeded on every
 * run; see backend/src/scripts/e2eServer.ts) and its own app (port 5174), so it runs alongside
 * `npm run dev` without touching development data. Locally it uses the installed Microsoft Edge;
 * CI installs Playwright's Chromium.
 */
const API_PORT = 4100;
const APP_PORT = 5174;
const CI = !!process.env.CI;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  // The tests share one seeded database and change it, so they run one at a time, in file order.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['github'], ['html', { open: 'never', outputFolder: 'e2e-report' }]] : [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  outputDir: 'e2e-results',
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    channel: CI ? undefined : 'msedge',
    locale: 'en-GB',
    timezoneId: 'Africa/Cairo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], channel: CI ? undefined : 'msedge', viewport: { width: 1280, height: 800 } } }],
  webServer: [
    {
      command: 'npm --prefix ../backend run e2e:server',
      url: `http://localhost:${API_PORT}/graphql`,
      // Always a fresh seed: the tests change the data.
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'pipe',
      env: { E2E_API_PORT: String(API_PORT), E2E_APP_PORT: String(APP_PORT) },
    },
    {
      command: `npx vite --port ${APP_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${APP_PORT}`,
      reuseExistingServer: !CI,
      timeout: 60_000,
      env: { API_URL: `http://localhost:${API_PORT}`, VITE_CACHE_DIR: 'node_modules/.vite-e2e' },
    },
  ],
});
