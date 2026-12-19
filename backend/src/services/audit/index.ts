/**
 * Hash-chained, append-only audit log (FR5.2, NFR 3.3.2).
 *
 *   hash(n) = SHA-256( hash(n-1) + "\n" + canonicalJson(row n contents) )
 *
 * - Written inside the caller's transaction (as a savepoint), so an audit entry exists exactly
 *   when the change it describes was committed.
 * - The single chain-head row is locked (FOR UPDATE) while appending, so concurrent writers
 *   are serialised and the chain can never fork. The lock is held until the caller commits.
 * - The database trigger blocks UPDATE/DELETE/TRUNCATE; verifyAuditChain() detects what the
 *   trigger can't stop (a superuser disabling it): edited rows, re-hashed rows, deleted rows
 *   and a cut-off tail. Tamper-EVIDENT, not tamper-proof.
 */
import { isIP } from 'node:net';
import { asc, eq, gt, sql } from 'drizzle-orm';
import { db, type DbOrTx } from '../../db/client.js';
import { auditChainHead, auditLogs } from '../../db/schema/index.js';
import { canonicalJson } from '../../lib/canonicalJson.js';
import { sha256Hex } from '../../lib/crypto.js';

export const GENESIS_HASH = '0'.repeat(64);
const HASH_VERSION = 1;

export type AuditActionName = (typeof auditLogs.action.enumValues)[number];
type RoleName = NonNullable<(typeof auditLogs.$inferInsert)['actorRole']>;

export interface AuditEvent {
  action: AuditActionName;
  entityType: string;
  entityId?: string | null;
  actorUserId?: string | null;
  actorRole?: RoleName | null;
  patientId?: string | null;
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  /** Never put passwords, tokens, codes or National IDs here. */
  details?: Record<string, unknown> | null;
}

/** The exact fields covered by the hash, in a fixed shape. */
interface HashedFields {
  v: number;
  occurredAt: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  patientId: string | null;
  requestId: string | null;
  ip: string | null;
  userAgent: string | null;
  details: unknown;
}

export function computeAuditHash(prevHash: string, fields: HashedFields): string {
  return sha256Hex(`${prevHash}\n${canonicalJson(fields)}`);
}

const uuidOrNull = (v: string | null | undefined) => (v ? v.toLowerCase() : null);

/** Records an audit event inside the caller's transaction (or its own, if given `db`). */
export async function recordAudit(dbOrTx: DbOrTx, event: AuditEvent): Promise<{ id: number; hash: string }> {
  // .transaction() on a transaction is a SAVEPOINT; on `db` it is a new transaction.
  return dbOrTx.transaction(async (tx) => {
    const [head] = await tx.select().from(auditChainHead).where(eq(auditChainHead.id, 1)).for('update');
    if (!head) throw new Error('audit_chain_head is missing; run the migrations');

    // Store values exactly as Postgres will return them, so verification recomputes the same hash.
    let ip: string | null = null;
    if (event.ip && isIP(event.ip)) {
      // host() gives the same text the inet column returns ("::1", not "::1/128").
      const r = await tx.execute<{ ip: string }>(sql`select host(${event.ip}::inet) as ip`);
      ip = r.rows[0]?.ip ?? null;
    }
    const details = event.details == null ? null : (JSON.parse(canonicalJson(event.details)) as Record<string, unknown>);
    const occurredAt = new Date(); // millisecond precision round-trips exactly through timestamptz

    const fields: HashedFields = {
      v: HASH_VERSION,
      occurredAt: occurredAt.toISOString(),
      actorUserId: uuidOrNull(event.actorUserId),
      actorRole: event.actorRole ?? null,
      action: event.action,
      entityType: event.entityType,
      entityId: uuidOrNull(event.entityId),
      patientId: uuidOrNull(event.patientId),
      requestId: event.requestId ?? null,
      ip,
      userAgent: event.userAgent?.slice(0, 500) ?? null,
      details,
    };
    const hash = computeAuditHash(head.lastHash, fields);

    const [row] = await tx
      .insert(auditLogs)
      .values({
        occurredAt,
        actorUserId: fields.actorUserId,
        actorRole: event.actorRole ?? null,
        action: event.action,
        entityType: fields.entityType,
        entityId: fields.entityId,
        patientId: fields.patientId,
        requestId: fields.requestId,
        ip: fields.ip,
        userAgent: fields.userAgent,
        details,
        prevHash: head.lastHash,
        hash,
      })
      .returning({ id: auditLogs.id });

    await tx
      .update(auditChainHead)
      .set({ lastAuditId: row!.id, lastHash: hash, updatedAt: new Date() })
      .where(eq(auditChainHead.id, 1));
    return { id: row!.id, hash };
  });
}

// ── Verification ──────────────────────────────────────────────────────────

export type AuditProblem =
  /** The row's contents no longer match its hash: it was edited. */
  | 'HASH_MISMATCH'
  /** The row doesn't point at the previous row's hash: a row before it was deleted, inserted or re-hashed. */
  | 'BROKEN_LINK'
  /** The chain head doesn't match the last row: rows were removed from the end, or the head was changed. */
  | 'HEAD_MISMATCH';

export interface AuditChainReport {
  valid: boolean;
  checkedRows: number;
  lastId: number | null;
  /** First problem found (verification stops there; everything after it is untrusted). */
  problem: { kind: AuditProblem; auditId: number | null; detail: string } | null;
  verifiedAt: Date;
}

const BATCH = 1000;

/** Walks the whole chain from the first row and checks every link and hash. */
export async function verifyAuditChain(): Promise<AuditChainReport> {
  let prev = GENESIS_HASH;
  let lastId: number | null = null;
  let checked = 0;
  const fail = (kind: AuditProblem, auditId: number | null, detail: string): AuditChainReport => ({
    valid: false,
    checkedRows: checked,
    lastId,
    problem: { kind, auditId, detail },
    verifiedAt: new Date(),
  });

  for (;;) {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(lastId === null ? undefined : gt(auditLogs.id, lastId))
      .orderBy(asc(auditLogs.id))
      .limit(BATCH);
    if (rows.length === 0) break;

    for (const r of rows) {
      if (r.prevHash !== prev) {
        return fail('BROKEN_LINK', r.id, 'prev_hash does not match the previous entry');
      }
      const expected = computeAuditHash(r.prevHash, {
        v: HASH_VERSION,
        occurredAt: r.occurredAt.toISOString(),
        actorUserId: r.actorUserId,
        actorRole: r.actorRole,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        patientId: r.patientId,
        requestId: r.requestId,
        ip: r.ip,
        userAgent: r.userAgent,
        details: r.details ?? null,
      });
      if (expected !== r.hash) {
        return fail('HASH_MISMATCH', r.id, 'entry contents do not match its hash');
      }
      prev = r.hash;
      lastId = r.id;
      checked++;
    }
  }

  const [head] = await db.select().from(auditChainHead).where(eq(auditChainHead.id, 1));
  if (!head || head.lastHash !== prev || (head.lastAuditId ?? null) !== lastId) {
    return fail('HEAD_MISMATCH', lastId, 'chain head does not match the last entry');
  }
  return { valid: true, checkedRows: checked, lastId, problem: null, verifiedAt: new Date() };
}
