/**
 * Runs once before the integration tests: drops and recreates smart_healthcare_test and
 * applies every migration, so each run starts from the exact production schema.
 */
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

export default async function setup() {
  await rm(path.join(tmpdir(), 'smart-healthcare-test-uploads'), { recursive: true, force: true });
  const url = process.env.SHC_TEST_DATABASE_URL;
  if (!url) throw new Error('No test database URL: set DATABASE_URL in backend/.env or TEST_DATABASE_URL');

  const target = new URL(url);
  const dbName = decodeURIComponent(target.pathname.slice(1));
  // Safety net: never drop anything that isn't clearly a test database.
  if (!/_test$/.test(dbName)) throw new Error(`Refusing to reset "${dbName}": test database names must end in _test`);

  const admin = new URL(url);
  admin.pathname = '/postgres';
  const adminClient = new pg.Client({ connectionString: admin.toString() });
  await adminClient.connect();
  try {
    await adminClient.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await adminClient.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await adminClient.end();
  }

  const pool = new pg.Pool({ connectionString: url });
  try {
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: './drizzle',
      migrationsTable: '__drizzle_migrations',
      migrationsSchema: 'public',
    });
  } finally {
    await pool.end();
  }
}
