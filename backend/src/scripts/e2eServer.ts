/**
 * The backend for the end-to-end tests (frontend/e2e):  npm run e2e:server
 *
 * Every start drops and recreates its own database (smart_healthcare_e2e_test, on the same server
 * as DATABASE_URL, or E2E_DATABASE_URL), applies the migrations, fills it with the demo seed and
 * serves the API on port 4100 for the app on port 5174. The development database is never touched.
 *
 * It uses fixed, test-only secrets, never the ones in backend/.env. Codes that would be emailed
 * are written to a file the tests read (see E2E_STATE_DIR below), together with the seed's
 * prescription codes. Refuses in production.
 */
import { mkdir, rm, writeFile, appendFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/** Shared with frontend/e2e/support/state.ts. */
const STATE_DIR = process.env.E2E_STATE_DIR ?? path.join(tmpdir(), 'smart-healthcare-e2e');

function databaseUrl(): string {
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL;
  // Only DATABASE_URL is read from backend/.env, for the server's address; its secrets are not used.
  const base = process.env.DATABASE_URL ?? (existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')).DATABASE_URL : undefined);
  if (!base) throw new Error('No database server: set DATABASE_URL (or E2E_DATABASE_URL), or add backend/.env');
  const url = new URL(base);
  url.pathname = '/smart_healthcare_e2e_test';
  return url.toString();
}

async function resetDatabase(url: string) {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  // Same safety net as the integration tests: only a database whose name ends in _test is dropped.
  if (!/_test$/.test(name)) throw new Error(`Refusing to reset "${name}": end-to-end database names must end in _test`);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
  const pool = new pg.Pool({ connectionString: url });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder: './drizzle', migrationsTable: '__drizzle_migrations', migrationsSchema: 'public' });
  } finally {
    await pool.end();
  }
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('The end-to-end server never runs in production.');
  const url = databaseUrl();

  // Set before anything reads the configuration (src/config/env.ts loads on first import).
  Object.assign(process.env, {
    NODE_ENV: 'development',
    PORT: process.env.E2E_API_PORT ?? '4100',
    CORS_ORIGIN: `http://localhost:${process.env.E2E_APP_PORT ?? '5174'}`,
    LOG_LEVEL: process.env.E2E_LOG_LEVEL ?? 'warn',
    // The browser tests sign in dozens of times a minute from one address.
    RATE_LIMITS: 'off',
    DATABASE_URL: url,
    JWT_SECRET: 'e2e-only-jwt-secret-0123456789abcdefghijklmnopq',
    EMERGENCY_SECRET: 'e2e-only-emergency-secret-0123456789abcdefghi',
    NID_ENC_KEY: Buffer.alloc(32, 3).toString('base64'),
    NID_HMAC_KEY: Buffer.alloc(32, 4).toString('base64'),
    BCRYPT_COST: '4',
    UPLOAD_DIR: path.join(STATE_DIR, 'uploads'),
  });

  await rm(STATE_DIR, { recursive: true, force: true });
  await mkdir(STATE_DIR, { recursive: true });
  await resetDatabase(url);

  const { seedDemo } = await import('../seed/demo.js');
  const summary = await seedDemo();
  await writeFile(path.join(STATE_DIR, 'seed.json'), JSON.stringify(summary, null, 2));

  // Codes that would be emailed, one JSON object per line, newest last.
  const { setOtpSender } = await import('../services/auth/otpDelivery.js');
  const outbox = path.join(STATE_DIR, 'outbox.jsonl');
  await writeFile(outbox, '');
  setOtpSender(async (message) => appendFile(outbox, `${JSON.stringify({ ...message, at: Date.now() })}\n`));

  await import('../server.js');
}

main().catch((err) => {
  console.error('End-to-end server failed to start:', err);
  process.exit(1);
});
