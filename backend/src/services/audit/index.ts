/**
 * Hash-chained, append-only audit log (FR5.2, NFR 3.3.2).
 *
 *   hash(n) = SHA-256( hash(n-1) + "\n" + canonicalJson(row n contents) )
 *
 * - Written inside the caller's transaction (as a savepoint), so an audit entry exists exactly
 *   when the change it describes was committed.
 * - The single chain-head row is locked (FOR UPDATE) while appending, so concurrent writers
 *   are serialised and the chain can never fork. The lock is held until the caller commits.
 * - Entries with no change to go with (reads) are group-committed: those arriving together share
 *   one lock and one insert (Phase 6.3; it made audited reads scale under load).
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

/**
 * The text Postgres returns for an inet value (host() gives "::1", not "::1/128"), so verification
 * recomputes the same hash. Cached: requests come from the same few addresses over and over.
 */
const ipText = new Map<string, string | null>();
async function storedIp(tx: DbOrTx, ip: string | null | undefined): Promise<string | null> {
  if (!ip || !isIP(ip)) return null;
  if (ipText.has(ip)) return ipText.get(ip)!;
  const r = await tx.execute<{ ip: string }>(sql`select host(${ip}::inet) as ip`);
  const text = r.rows[0]?.ip ?? null;
  if (ipText.size > 10_000) ipText.clear();
  ipText.set(ip, text);
  return text;
}

type Appended = { id: number; hash: string };

/** Appends events to the chain, in order, under one lock on the chain head. */
async function appendToChain(tx: DbOrTx, events: AuditEvent[]): Promise<Appended[]> {
  const [head] = await tx.select().from(auditChainHead).where(eq(auditChainHead.id, 1)).for('update');
  if (!head) throw new Error('audit_chain_head is missing; run the migrations');

  const occurredAt = new Date(); // millisecond precision round-trips exactly through timestamptz
  let prevHash = head.lastHash;
  const rows: Array<typeof auditLogs.$inferInsert & { hash: string }> = [];
  for (const event of events) {
    // Store values exactly as Postgres will return them, so verification recomputes the same hash.
    const details = event.details == null ? null : (JSON.parse(canonicalJson(event.details)) as Record<string, unknown>);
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
      ip: await storedIp(tx, event.ip),
      userAgent: event.userAgent?.slice(0, 500) ?? null,
      details,
    };
    const hash = computeAuditHash(prevHash, fields);
    rows.push({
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
      prevHash,
      hash,
    });
    prevHash = hash;
  }

  const inserted = (await tx.insert(auditLogs).values(rows).returning({ id: auditLogs.id, hash: auditLogs.hash })).sort((a, b) => a.id - b.id);
  // The chain is verified in id order, so the ids must follow the order the hashes were chained in.
  if (inserted.some((r, i) => r.hash !== rows[i]!.hash)) throw new Error('Audit entries were numbered out of chain order');

  const last = inserted.at(-1)!;
  await tx.update(auditChainHead).set({ lastAuditId: last.id, lastHash: last.hash, updatedAt: new Date() }).where(eq(auditChainHead.id, 1));
  return inserted;
}

/**
 * Group commit for audit entries that stand on their own (reads: nothing else to commit with).
 * Entries queued at the same moment, from any request, are appended in one transaction, so the
 * chain head is locked once per group rather than once per entry. Each caller still waits until
 * its own entry is committed before going on, as before. If a group fails, its entries are
 * retried one by one, so one bad entry can't fail other people's requests.
 */
const MAX_GROUP = 200;
const queue: Array<{ event: AuditEvent; resolve: (a: Appended) => void; reject: (e: unknown) => void }> = [];
let draining = false;

async function drain(): Promise<void> {
  try {
    while (queue.length) {
      const group = queue.splice(0, MAX_GROUP);
      try {
        const out = await db.transaction((tx) => appendToChain(tx, group.map((g) => g.event)));
        group.forEach((g, i) => g.resolve(out[i]!));
      } catch (err) {
        if (group.length === 1) group[0]!.reject(err);
        else
          for (const g of group) {
            try {
              g.resolve((await db.transaction((tx) => appendToChain(tx, [g.event])))[0]!);
            } catch (one) {
              g.reject(one);
            }
          }
      }
    }
  } finally {
    draining = false;
  }
}

/**
 * Records an audit event. Inside a caller's transaction (`tx`) it is part of that transaction,
 * so the entry exists exactly when the change it describes is committed. Given `db`, it joins
 * the next group commit and resolves once committed.
 */
export async function recordAudit(dbOrTx: DbOrTx, event: AuditEvent): Promise<Appended> {
  if (dbOrTx !== db) {
    // .transaction() on a transaction is a SAVEPOINT.
    return (await dbOrTx.transaction((tx) => appendToChain(tx, [event])))[0]!;
  }
  return new Promise<Appended>((resolve, reject) => {
    queue.push({ event, resolve, reject });
    if (!draining) {
      draining = true;
      // Let the other resolvers of this request (and other requests) queue theirs first.
      setImmediate(() => void drain());
    }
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
