import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import * as schema from './schema/index.js';

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

// An idle client erroring (e.g. the database restarted) must not crash the process.
pool.on('error', (err) => {
  logger.error({ err }, 'PostgreSQL pool error');
});

// casing: TypeScript camelCase fields map to snake_case columns (must match drizzle.config.ts).
export const db = drizzle({ client: pool, schema, casing: 'snake_case' });
export type Db = typeof db;
/** A transaction handle from db.transaction(...). */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Functions that can run either standalone or inside a caller's transaction take this. */
export type DbOrTx = Db | Tx;

/** Runs `select 1`; true when the database answers. */
export async function pingDatabase(): Promise<boolean> {
  try {
    await db.execute(sql`select 1`);
    return true;
  } catch (err) {
    logger.warn({ err }, 'Database ping failed');
    return false;
  }
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
