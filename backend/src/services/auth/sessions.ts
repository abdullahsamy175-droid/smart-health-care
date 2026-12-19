import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db, type DbOrTx } from '../../db/client.js';
import { sessions, users } from '../../db/schema/index.js';
import type { AuthFailureReason } from '../../graphql/errors.js';
import { randomToken, sha256Hex } from '../../lib/crypto.js';
import { recordAudit } from '../audit/index.js';
import type { AccessClaims, Role } from './tokens.js';

/** Only write last_activity_at when it is older than this, to avoid a DB write on every request. */
const ACTIVITY_WRITE_INTERVAL_MS = 60_000;

export type RevokeReason = 'logout' | 'logout_all' | 'rotated' | 'reuse_detected' | 'idle_timeout' | 'expired' | 'account_disabled';

export interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export interface AuthInfo {
  userId: string;
  sessionId: string;
  role: Role;
}

export type UserRow = typeof users.$inferSelect;
type SessionRow = typeof sessions.$inferSelect;

const idleLimitMs = () => env.SESSION_IDLE_TIMEOUT_MINUTES * 60_000;
export const hashRefreshToken = (token: string) => sha256Hex(token);

function isIdle(session: SessionRow, now: number): boolean {
  return now - session.lastActivityAt.getTime() > idleLimitMs();
}

/**
 * Starts a session and returns the opaque refresh token (only its SHA-256 hash is stored).
 * Pass `familyId`/`expiresAt` when rotating so the family keeps its absolute lifetime.
 */
export async function createSession(
  tx: DbOrTx,
  userId: string,
  meta: RequestMeta,
  family?: { familyId: string; expiresAt: Date },
): Promise<{ session: SessionRow; refreshToken: string }> {
  const refreshToken = randomToken(32);
  const now = new Date();
  const [session] = await tx
    .insert(sessions)
    .values({
      userId,
      familyId: family?.familyId ?? randomUUID(),
      refreshTokenHash: hashRefreshToken(refreshToken),
      userAgent: meta.userAgent?.slice(0, 500) ?? null,
      ip: meta.ip ?? null,
      lastActivityAt: now,
      expiresAt: family?.expiresAt ?? new Date(now.getTime() + env.SESSION_ABSOLUTE_TTL_DAYS * 86_400_000),
    })
    .returning();
  return { session: session!, refreshToken };
}

async function revoke(tx: DbOrTx, sessionId: string, reason: RevokeReason, replacedBy?: string): Promise<void> {
  await tx
    .update(sessions)
    .set({ revokedAt: new Date(), revokeReason: reason, replacedBy: replacedBy ?? null })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
}

/**
 * Checks the session behind an access token on every request: still open, not past its
 * absolute expiry, not idle for more than SESSION_IDLE_TIMEOUT_MINUTES, account active.
 * An idle session is revoked on the spot. Activity is recorded (at most once a minute).
 * The role comes from the database, not the token, so a role change applies immediately.
 */
export async function validateSession(
  claims: AccessClaims,
): Promise<{ ok: true; auth: AuthInfo } | { ok: false; reason: AuthFailureReason }> {
  const [row] = await db
    .select({ session: sessions, user: { id: users.id, role: users.role, status: users.status } })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, claims.sessionId))
    .limit(1);

  if (!row || row.session.userId !== claims.userId) return { ok: false, reason: 'INVALID_TOKEN' };
  const { session, user } = row;
  const now = Date.now();

  // Account status first, so a suspended user is told why rather than just "session revoked".
  if (user.status !== 'active') return { ok: false, reason: 'ACCOUNT_DISABLED' };
  if (session.revokedAt) return { ok: false, reason: 'SESSION_REVOKED' };
  if (session.expiresAt.getTime() <= now) {
    await revoke(db, session.id, 'expired');
    return { ok: false, reason: 'SESSION_EXPIRED' };
  }
  if (isIdle(session, now)) {
    await revoke(db, session.id, 'idle_timeout');
    return { ok: false, reason: 'SESSION_IDLE_TIMEOUT' };
  }

  if (now - session.lastActivityAt.getTime() > ACTIVITY_WRITE_INTERVAL_MS) {
    await db.update(sessions).set({ lastActivityAt: new Date(now) }).where(eq(sessions.id, session.id));
  }
  return { ok: true, auth: { userId: user.id, sessionId: session.id, role: user.role } };
}

export type RotateResult =
  | { ok: true; user: UserRow; session: SessionRow; refreshToken: string }
  | { ok: false; reason: AuthFailureReason };

/**
 * Exchanges a refresh token for a new one (rotation). The old token is revoked and points
 * at its replacement. Presenting an already-rotated token means it was copied or stolen:
 * the whole family is revoked, logging out every device that descended from that login.
 * Runs in its own transaction and never throws for auth failures, so revocations commit.
 */
export async function rotateRefreshToken(refreshToken: string, meta: RequestMeta): Promise<RotateResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ session: sessions, user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.refreshTokenHash, hashRefreshToken(refreshToken)))
      .limit(1)
      .for('update', { of: sessions });

    if (!row) return { ok: false, reason: 'INVALID_TOKEN' } as const;
    const { session, user } = row;
    const now = Date.now();

    if (session.revokedAt) {
      if (session.revokeReason === 'rotated') {
        await tx
          .update(sessions)
          .set({ revokedAt: new Date(), revokeReason: 'reuse_detected' })
          .where(and(eq(sessions.familyId, session.familyId), isNull(sessions.revokedAt)));
        await recordAudit(tx, {
          action: 'session_revoked',
          entityType: 'session_family',
          entityId: session.familyId,
          actorUserId: user.id,
          actorRole: user.role,
          ip: meta.ip,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
          details: { reason: 'refresh_token_reuse_detected' },
        });
      }
      return { ok: false, reason: 'SESSION_REVOKED' } as const;
    }
    if (session.expiresAt.getTime() <= now) {
      await revoke(tx, session.id, 'expired');
      return { ok: false, reason: 'SESSION_EXPIRED' } as const;
    }
    if (isIdle(session, now)) {
      await revoke(tx, session.id, 'idle_timeout');
      return { ok: false, reason: 'SESSION_IDLE_TIMEOUT' } as const;
    }
    if (user.status !== 'active') {
      await revoke(tx, session.id, 'account_disabled');
      return { ok: false, reason: 'ACCOUNT_DISABLED' } as const;
    }

    const next = await createSession(tx, user.id, meta, { familyId: session.familyId, expiresAt: session.expiresAt });
    await revoke(tx, session.id, 'rotated', next.session.id);
    return { ok: true, user, session: next.session, refreshToken: next.refreshToken } as const;
  });
}

export async function revokeSessionById(tx: DbOrTx, sessionId: string, reason: RevokeReason): Promise<void> {
  await revoke(tx, sessionId, reason);
}

/** Revokes the session a refresh token belongs to (logout when the access token has expired). */
export async function revokeByRefreshToken(tx: DbOrTx, refreshToken: string, reason: RevokeReason): Promise<string | null> {
  const [row] = await tx
    .update(sessions)
    .set({ revokedAt: new Date(), revokeReason: reason })
    .where(and(eq(sessions.refreshTokenHash, hashRefreshToken(refreshToken)), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id, userId: sessions.userId });
  return row?.userId ?? null;
}

export async function revokeAllForUser(tx: DbOrTx, userId: string, reason: RevokeReason): Promise<number> {
  const rows = await tx
    .update(sessions)
    .set({ revokedAt: new Date(), revokeReason: reason })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  return rows.length;
}
