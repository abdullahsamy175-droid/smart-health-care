import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Two projects:
 *   unit         – *.test.ts, no database needed
 *   integration  – *.int.test.ts, run one file at a time against a throwaway database
 *                  (smart_healthcare_test) that is dropped, recreated and migrated each run.
 *
 * The test database lives on the same server as DATABASE_URL in backend/.env, or
 * TEST_DATABASE_URL if set. Development data is never touched.
 */
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const baseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
let testDatabaseUrl = '';
if (baseUrl) {
  const u = new URL(baseUrl);
  if (!process.env.TEST_DATABASE_URL) u.pathname = '/smart_healthcare_test';
  testDatabaseUrl = u.toString();
}
// Read by src/test/globalSetup.ts (runs in this process).
process.env.SHC_TEST_DATABASE_URL = testDatabaseUrl;

const testEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: testDatabaseUrl || 'postgresql://unset/unset',
  // Fixed, test-only secrets. Never used outside tests.
  JWT_SECRET: 'test-only-jwt-secret-0123456789abcdefghijklmnop',
  EMERGENCY_SECRET: 'test-only-emergency-secret-0123456789abcdefgh',
  NID_ENC_KEY: Buffer.alloc(32, 1).toString('base64'),
  NID_HMAC_KEY: Buffer.alloc(32, 2).toString('base64'),
  BCRYPT_COST: '4', // fast hashing in tests; production default is 12
  UPLOAD_DIR: path.join(tmpdir(), 'smart-healthcare-test-uploads'), // emptied by globalSetup
  MAX_UPLOAD_MB: '1',
  // Tests sign in many times a minute from one address; security.int.test.ts turns limits on.
  RATE_LIMITS: 'off',
};

export default defineConfig({
  test: {
    environment: 'node',
    env: testEnv,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // e2eServer.ts is exercised by the end-to-end tests (frontend/e2e), loadTest.ts by `npm run load:test`.
      exclude: ['src/**/*.test.ts', 'src/test/**', 'src/server.ts', 'src/scripts/e2eServer.ts', 'src/scripts/loadTest.ts', 'src/db/schema/**'],
      reporter: ['text-summary', 'html', 'json-summary'],
      reportsDirectory: 'coverage',
      // A floor, not a goal: CI fails if coverage drops below today's level.
      thresholds: { lines: 90, statements: 88, functions: 94, branches: 78 },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.int.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['src/**/*.int.test.ts'],
          globalSetup: ['src/test/globalSetup.ts'],
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
