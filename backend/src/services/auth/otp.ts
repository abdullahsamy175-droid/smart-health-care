import { randomInt } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { env } from '../../config/env.js';
import type { DbOrTx } from '../../db/client.js';
import { oneTimeCodes } from '../../db/schema/index.js';
import { hmacSha256Hex, sha256Hex, timingSafeEqualHex } from '../../lib/crypto.js';

export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

type Purpose = 'email_verification' | 'phone_verification' | 'login' | 'password_reset';

// 6-digit codes are low-entropy, so they are hashed with a server-side key (pepper):
// a leaked database alone is not enough to brute-force them.
const pepper = Buffer.from(sha256Hex(`otp-pepper:v1:${env.JWT_SECRET}`), 'hex');
const hashCode = (code: string) => hmacSha256Hex(pepper, code);

/** Creates a new code (superseding any open one for the same purpose) and returns it for delivery. */
export async function issueOtp(tx: DbOrTx, userId: string, purpose: Purpose): Promise<string> {
  const now = new Date();
  await tx
    .update(oneTimeCodes)
    .set({ consumedAt: now })
    .where(and(eq(oneTimeCodes.userId, userId), eq(oneTimeCodes.purpose, purpose), isNull(oneTimeCodes.consumedAt)));

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await tx.insert(oneTimeCodes).values({
    userId,
    purpose,
    codeHash: hashCode(code),
    expiresAt: new Date(now.getTime() + OTP_TTL_MINUTES * 60_000),
  });
  return code;
}

/** Seconds the user must wait before another code can be sent (0 = may send now). */
export async function resendWaitSeconds(tx: DbOrTx, userId: string, purpose: Purpose): Promise<number> {
  const [last] = await tx
    .select({ createdAt: oneTimeCodes.createdAt })
    .from(oneTimeCodes)
    .where(and(eq(oneTimeCodes.userId, userId), eq(oneTimeCodes.purpose, purpose)))
    .orderBy(desc(oneTimeCodes.createdAt))
    .limit(1);
  if (!last) return 0;
  const elapsed = (Date.now() - last.createdAt.getTime()) / 1000;
  return Math.max(0, Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsed));
}

export type OtpCheck = 'ok' | 'invalid' | 'expired' | 'too_many_attempts';

/**
 * Checks a code. A wrong guess is counted, so call this in a transaction that COMMITS
 * (return the result and throw afterwards), or the attempt counter would be rolled back.
 */
export async function checkOtp(tx: DbOrTx, userId: string, purpose: Purpose, code: string): Promise<OtpCheck> {
  const [row] = await tx
    .select()
    .from(oneTimeCodes)
    .where(and(eq(oneTimeCodes.userId, userId), eq(oneTimeCodes.purpose, purpose), isNull(oneTimeCodes.consumedAt)))
    .orderBy(desc(oneTimeCodes.createdAt))
    .limit(1)
    .for('update');

  if (!row || row.expiresAt.getTime() <= Date.now()) return 'expired';
  if (row.attempts >= OTP_MAX_ATTEMPTS) return 'too_many_attempts';

  if (!/^\d{6}$/.test(code) || !timingSafeEqualHex(hashCode(code), row.codeHash)) {
    await tx
      .update(oneTimeCodes)
      .set({ attempts: row.attempts + 1 })
      .where(eq(oneTimeCodes.id, row.id));
    return row.attempts + 1 >= OTP_MAX_ATTEMPTS ? 'too_many_attempts' : 'invalid';
  }

  await tx.update(oneTimeCodes).set({ consumedAt: new Date() }).where(eq(oneTimeCodes.id, row.id));
  return 'ok';
}
