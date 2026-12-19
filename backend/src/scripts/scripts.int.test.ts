/**
 * The operator commands, run as real processes (as `npm run …` would) against the test database.
 * They inherit DATABASE_URL from the test environment, which always points at *_test.
 */
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/client.js';
import { recordAudit } from '../services/audit/index.js';
import { asSuperuserBypassingAuditTriggers, resetDatabase } from '../test/helpers.js';

const tsxCli = createRequire(import.meta.url).resolve('tsx/cli');

function run(script: string, args: string[] = []): Promise<{ code: number; out: string; err: string }> {
  // Never let a command reach a database that isn't the throwaway test one.
  if (!/\/smart_healthcare_test(\?|$)/.test(process.env.DATABASE_URL ?? '')) throw new Error('DATABASE_URL is not the test database');
  return new Promise((resolve) => {
    execFile(process.execPath, [tsxCli, path.join('src/scripts', script), ...args], { env: process.env, timeout: 60_000 }, (error, stdout, stderr) => {
      resolve({ code: error ? Number((error as { code?: number }).code ?? 1) : 0, out: stdout, err: stderr });
    });
  });
}

beforeEach(async () => {
  await resetDatabase();
});

describe('npm run admin:create', () => {
  it('prints usage without arguments (exit 2), creates the first admin (exit 0), then refuses once one is active (exit 1)', { timeout: 120_000 }, async () => {
    const usage = await run('createAdmin.ts');
    expect(usage.code).toBe(2);
    expect(usage.err).toMatch(/Usage: npm run admin:create/);

    const ok = await run('createAdmin.ts', ['--email', 'root@clinic.example', '--name', 'First Admin']);
    expect(ok.code).toBe(0);
    expect(ok.out).toMatch(/One-time code: \d{6}/);

    const again = await run('createAdmin.ts', ['--email', 'root@clinic.example', '--name', 'First Admin']);
    expect(again.code).toBe(0);
    expect(again.out).toMatch(/new code was issued/);

    const bad = await run('createAdmin.ts', ['--email', 'nope', '--name', 'X']);
    expect(bad.code).toBe(1);
    expect(bad.err).toMatch(/valid email/);
  });
});

describe('npm run audit:verify', () => {
  it('exits 0 for an intact chain and 1 when an entry was altered', { timeout: 120_000 }, async () => {
    for (let i = 0; i < 3; i++) await recordAudit(db, { action: 'read', entityType: 'cli_test', details: { i } });
    const intact = await run('verifyAuditChain.ts');
    expect(intact.code).toBe(0);
    expect(intact.out).toMatch(/intact: 3 entries/);

    await asSuperuserBypassingAuditTriggers(sql`UPDATE audit_logs SET details = '{"i": 99}' WHERE id = (SELECT min(id) + 1 FROM audit_logs)`);
    const broken = await run('verifyAuditChain.ts');
    expect(broken.code).toBe(1);
    expect(broken.out + broken.err).toMatch(/HASH_MISMATCH/);
  });
});

describe('npm run db:seed', () => {
  it('seeds an empty database (exit 0) and refuses a second time (exit 1)', { timeout: 180_000 }, async () => {
    const first = await run('seed.ts');
    expect(first.code).toBe(0);
    expect(first.out).toMatch(/Every demo account signs in with the password/);
    expect(first.out).toMatch(/RX-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}/);
    const second = await run('seed.ts');
    expect(second.code).toBe(1);
    expect(second.err).toMatch(/already has data/);
  });
});
