import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/client.js';
import { auditChainHead, auditLogs, users } from '../../db/schema/index.js';
import { canonicalJson } from '../../lib/canonicalJson.js';
import {
  asSuperuserBypassingAuditTriggers,
  firstErrorCode,
  resetDatabase,
  startTestServer,
  type TestServer,
} from '../../test/helpers.js';
import { hashPassword } from '../auth/password.js';
import { type AuditEvent, computeAuditHash, GENESIS_HASH, recordAudit, verifyAuditChain } from './index.js';

let api: TestServer;
beforeAll(async () => {
  api = await startTestServer();
});
afterAll(async () => {
  await api.close();
});
beforeEach(async () => {
  await resetDatabase();
});

const event = (i: number) => ({
  action: 'read' as const,
  entityType: 'patient',
  entityId: crypto.randomUUID(),
  actorUserId: crypto.randomUUID(),
  actorRole: 'doctor' as const,
  patientId: crypto.randomUUID(),
  requestId: `req-${i}`,
  ip: '10.0.0.1',
  userAgent: 'vitest',
  details: { index: i, fields: ['diagnoses'] },
});

async function writeChain(count: number) {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) ids.push((await recordAudit(db, event(i))).id);
  return ids;
}

const rows = () => db.select().from(auditLogs).orderBy(asc(auditLogs.id));

// ── Writing ───────────────────────────────────────────────────────────────
describe('recordAudit', () => {
  it('an empty log is a valid chain', async () => {
    expect(await verifyAuditChain()).toMatchObject({ valid: true, checkedRows: 0, lastId: null, problem: null });
  });

  it('links each entry to the previous one, starting from the genesis hash, and moves the head', async () => {
    const ids = await writeChain(3);
    const all = await rows();
    expect(all.map((r) => r.id)).toEqual(ids);
    expect(all[0]!.prevHash).toBe(GENESIS_HASH);
    expect(all[1]!.prevHash).toBe(all[0]!.hash);
    expect(all[2]!.prevHash).toBe(all[1]!.hash);

    const [head] = await db.select().from(auditChainHead);
    expect(head).toMatchObject({ lastAuditId: ids[2], lastHash: all[2]!.hash });
    expect(await verifyAuditChain()).toMatchObject({ valid: true, checkedRows: 3, lastId: ids[2] });
  });

  it('hashes are stable through Postgres: jsonb key order, unicode, IPv6 and IPv4-mapped addresses', async () => {
    await recordAudit(db, { ...event(1), ip: '0:0:0:0:0:0:0:1', details: { z: 1, a: { y: [1, 'two'], b: 'محمد' } } });
    await recordAudit(db, { ...event(2), ip: '::ffff:127.0.0.1', details: null });
    await recordAudit(db, { ...event(3), ip: 'not-an-ip', entityId: crypto.randomUUID().toUpperCase() });
    const all = await rows();
    expect(all[0]!.ip).toBe('::1'); // normalised before hashing
    expect(all[2]!.ip).toBeNull();
    expect(all[2]!.entityId).toBe(all[2]!.entityId!.toLowerCase());
    expect(await verifyAuditChain()).toMatchObject({ valid: true, checkedRows: 3 });
  });

  it('the trigger still refuses UPDATE and DELETE from the application', async () => {
    await writeChain(1);
    await expect(db.execute(sql`UPDATE audit_logs SET entity_type = 'x'`)).rejects.toThrow();
    await expect(db.execute(sql`DELETE FROM audit_logs`)).rejects.toThrow();
  });

  it('is part of the caller’s transaction: rolled back together with it', async () => {
    await writeChain(2);
    const [before] = await db.select().from(auditChainHead);
    await expect(
      db.transaction(async (tx) => {
        await recordAudit(tx, event(99));
        throw new Error('business change failed');
      }),
    ).rejects.toThrow('business change failed');

    expect(await db.$count(auditLogs)).toBe(2);
    const [after] = await db.select().from(auditChainHead);
    expect(after!.lastHash).toBe(before!.lastHash);
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it('never forks under concurrent writers', async () => {
    await Promise.all(Array.from({ length: 40 }, (_, i) => recordAudit(db, event(i))));
    const all = await rows();
    expect(all).toHaveLength(40);
    expect(new Set(all.map((r) => r.prevHash)).size).toBe(40); // every entry has a different parent
    expect(await verifyAuditChain()).toMatchObject({ valid: true, checkedRows: 40 });
  });

  it('group-commits entries that arrive together, mixed with writes inside transactions', async () => {
    const standalone = Array.from({ length: 300 }, (_, i) => recordAudit(db, event(i)));
    const inTx = Array.from({ length: 5 }, (_, i) => db.transaction((tx) => recordAudit(tx, event(1000 + i))));
    const results = await Promise.all([...standalone, ...inTx]);
    expect(new Set(results.map((r) => r.id)).size).toBe(305); // each caller got its own entry
    const all = await rows();
    expect(all).toHaveLength(305);
    // Each caller is told the entry it wrote.
    const byId = new Map(all.map((r) => [r.id, r]));
    results.forEach((r) => expect(byId.get(r.id)!.hash).toBe(r.hash));
    expect(await verifyAuditChain()).toMatchObject({ valid: true, checkedRows: 305 });
  });

  it('one bad entry in a group fails only its own caller', async () => {
    const bad = { ...event(0), action: 'not_an_action' as AuditEvent['action'] };
    const results = await Promise.allSettled([recordAudit(db, event(1)), recordAudit(db, bad), recordAudit(db, event(2))]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect(await rows()).toHaveLength(2);
    expect(await verifyAuditChain()).toMatchObject({ valid: true, checkedRows: 2 });
  });

  it('computeAuditHash matches the stored hash for an entry', async () => {
    await writeChain(1);
    const [r] = await rows();
    expect(
      computeAuditHash(r!.prevHash, {
        v: 1,
        occurredAt: r!.occurredAt.toISOString(),
        actorUserId: r!.actorUserId,
        actorRole: r!.actorRole,
        action: r!.action,
        entityType: r!.entityType,
        entityId: r!.entityId,
        patientId: r!.patientId,
        requestId: r!.requestId,
        ip: r!.ip,
        userAgent: r!.userAgent,
        details: JSON.parse(canonicalJson(r!.details)),
      }),
    ).toBe(r!.hash);
  });
});

// ── Tampering (simulating a superuser who switches the trigger off) ──────
describe('verifyAuditChain detects tampering', () => {
  it('an edited entry → HASH_MISMATCH at that entry', async () => {
    const ids = await writeChain(5);
    await asSuperuserBypassingAuditTriggers(sql`UPDATE audit_logs SET details = '{"index": 2, "fields": []}' WHERE id = ${ids[2]}`);
    expect(await verifyAuditChain()).toMatchObject({
      valid: false,
      checkedRows: 2,
      problem: { kind: 'HASH_MISMATCH', auditId: ids[2] },
    });
  });

  it.each([
    ['action', sql`action = 'update'`],
    ['actor', sql`actor_user_id = gen_random_uuid()`],
    ['timestamp', sql`occurred_at = occurred_at - interval '1 hour'`],
    ['patient', sql`patient_id = NULL`],
  ])('a changed %s → HASH_MISMATCH', async (_label, change) => {
    const ids = await writeChain(3);
    await asSuperuserBypassingAuditTriggers(sql`UPDATE audit_logs SET ${change} WHERE id = ${ids[1]}`);
    expect((await verifyAuditChain()).problem).toMatchObject({ kind: 'HASH_MISMATCH', auditId: ids[1] });
  });

  it('an edited entry whose hash was recomputed → BROKEN_LINK at the next entry', async () => {
    const ids = await writeChain(4);
    const target = (await rows())[1]!;
    const forged = computeAuditHash(target.prevHash, {
      v: 1,
      occurredAt: target.occurredAt.toISOString(),
      actorUserId: target.actorUserId,
      actorRole: target.actorRole,
      action: 'read',
      entityType: target.entityType,
      entityId: target.entityId,
      patientId: null, // attacker hides whose record was read
      requestId: target.requestId,
      ip: target.ip,
      userAgent: target.userAgent,
      details: target.details,
    });
    await asSuperuserBypassingAuditTriggers(
      sql`UPDATE audit_logs SET patient_id = NULL, hash = ${forged} WHERE id = ${ids[1]}`,
    );
    expect((await verifyAuditChain()).problem).toMatchObject({ kind: 'BROKEN_LINK', auditId: ids[2] });
  });

  it('a deleted entry in the middle → BROKEN_LINK at the entry after it', async () => {
    const ids = await writeChain(5);
    await asSuperuserBypassingAuditTriggers(sql`DELETE FROM audit_logs WHERE id = ${ids[2]}`);
    expect(await verifyAuditChain()).toMatchObject({
      valid: false,
      checkedRows: 2,
      problem: { kind: 'BROKEN_LINK', auditId: ids[3] },
    });
  });

  it('deleted entries at the end → HEAD_MISMATCH', async () => {
    const ids = await writeChain(4);
    await asSuperuserBypassingAuditTriggers(sql`DELETE FROM audit_logs WHERE id >= ${ids[2]}`);
    expect((await verifyAuditChain()).problem).toMatchObject({ kind: 'HEAD_MISMATCH' });
  });

  it('an inserted fake entry → BROKEN_LINK', async () => {
    const ids = await writeChain(3);
    await asSuperuserBypassingAuditTriggers(sql`
      INSERT INTO audit_logs (action, entity_type, prev_hash, hash)
      VALUES ('read', 'patient', ${GENESIS_HASH}, ${'f'.repeat(64)})`);
    const report = await verifyAuditChain();
    expect(report.problem?.kind).toBe('BROKEN_LINK');
    expect(Number(report.problem?.auditId)).toBeGreaterThan(ids[2]!);
  });
});

// ── Through the API ───────────────────────────────────────────────────────
describe('GraphQL verifyAuditChain', () => {
  const VERIFY = `{ verifyAuditChain { valid checkedRows lastId problem { kind auditId } } }`;

  async function signIn(role: 'admin' | 'doctor') {
    const email = `${role}@example.test`;
    await db.insert(users).values({
      email,
      passwordHash: await hashPassword('admin-password-1'),
      fullName: role,
      role,
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    const r = await api.gql(`mutation { login(email: "${email}", password: "admin-password-1") { accessToken } }`);
    return r.data!.login.accessToken as string;
  }

  it('admins can run it; the login itself is in the chain', async () => {
    const token = await signIn('admin');
    const r = await api.gql(VERIFY, {}, { token });
    expect(r.errors).toBeUndefined();
    expect(r.data!.verifyAuditChain).toMatchObject({ valid: true, checkedRows: 1, problem: null });
    const actions = (await rows()).map((x) => x.action);
    expect(actions).toEqual(['login', 'read']); // the check itself is audited
  });

  it('reports tampering', async () => {
    const token = await signIn('admin');
    const [first] = await rows();
    await asSuperuserBypassingAuditTriggers(sql`UPDATE audit_logs SET action = 'logout' WHERE id = ${first!.id}`);
    const r = await api.gql(VERIFY, {}, { token });
    expect(r.data!.verifyAuditChain).toMatchObject({
      valid: false,
      problem: { kind: 'HASH_MISMATCH', auditId: String(first!.id) },
    });
  });

  it('is forbidden to other roles', async () => {
    const token = await signIn('doctor');
    expect(firstErrorCode(await api.gql(VERIFY, {}, { token }))).toBe('FORBIDDEN');
    expect(firstErrorCode(await api.gql(VERIFY))).toBe('UNAUTHENTICATED');
  });
});

describe('auth events land in the chain inside their transactions', () => {
  it('registration, failed and successful logins, and logout are audited; chain stays valid', async () => {
    const pw = 'correct-horse-42';
    await api.gql(
      `mutation($i: RegisterPatientInput!) { registerPatient(input: $i) { userId } }`,
      { i: { nationalId: '29001010123456', email: 'a@example.test', password: pw, firstName: 'A', lastName: 'B', consentToDataAggregation: true } },
    );
    await db.update(users).set({ status: 'active', emailVerifiedAt: new Date() }).where(eq(users.email, 'a@example.test'));
    await api.gql(`mutation { login(email: "a@example.test", password: "wrong-password-9") { accessToken } }`);
    await api.gql(`mutation { login(email: "nobody@example.test", password: "x") { accessToken } }`);
    const ok = await api.gql(`mutation { login(email: "a@example.test", password: "${pw}") { accessToken } }`);
    await api.gql(`mutation { logout }`, {}, { token: ok.data!.login.accessToken });

    const all = await rows();
    expect(all.map((r) => r.action)).toEqual(['create', 'login_failed', 'login_failed', 'login', 'logout']);
    expect(all[0]!.patientId).not.toBeNull();
    expect(all[2]!.actorUserId).toBeNull(); // unknown email
    for (const r of all) expect(JSON.stringify(r.details ?? {})).not.toMatch(/29001010123456|correct-horse|wrong-password/);
    expect(await verifyAuditChain()).toMatchObject({ valid: true, checkedRows: 5 });
  });
});
