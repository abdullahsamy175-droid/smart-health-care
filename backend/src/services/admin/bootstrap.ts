/**
 * Creates the very first admin account, from the command line on the server
 * (`npm run admin:create`). Every later admin or staff account is created by an admin in the app.
 *
 * The person still sets their own password: the command prints a one-time code, and they call
 * `activateAccount(email, code, password)` within 10 minutes. No password is ever typed on the
 * command line, stored in shell history or known to the operator.
 */
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { users } from '../../db/schema/index.js';
import { randomToken } from '../../lib/crypto.js';
import { recordAudit } from '../audit/index.js';
import { issueOtp } from '../auth/otp.js';
import { hashPassword } from '../auth/password.js';
import { AppError } from '../../graphql/errors.js';
import { parseInput, text } from '../shared/validation.js';

const BootstrapSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(254)),
  fullName: text(200, 'Full name'),
});

export interface BootstrapResult {
  userId: string;
  email: string;
  /** Show this to the person once; it expires in 10 minutes. */
  code: string;
  /** True when the account already existed (pending) and only a new code was issued. */
  reissued: boolean;
}

export async function bootstrapAdmin(raw: { email?: string; fullName?: string }): Promise<BootstrapResult> {
  const input = parseInput(BootstrapSchema, raw);
  const email = input.email;

  return db.transaction(async (tx) => {
    // One at a time, so two operators can't both create a "first" admin.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bootstrap-admin'))`);

    const [active] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'admin'), eq(users.status, 'active')))
      .limit(1);
    if (active) {
      throw new AppError('CONFLICT', 'An admin account already exists. Further admins are created in the app by an admin.');
    }

    const [existing] = await tx.select().from(users).where(eq(users.email, email));
    if (existing) {
      if (existing.role !== 'admin' || existing.status !== 'pending_verification') {
        throw new AppError('CONFLICT', 'That email already belongs to another account.');
      }
      // The first attempt's code expired: issue a fresh one.
      const code = await issueOtp(tx, existing.id, 'email_verification');
      await recordAudit(tx, {
        action: 'update',
        entityType: 'user',
        entityId: existing.id,
        userAgent: 'cli:admin:create',
        details: { event: 'bootstrap_admin_code_reissued' },
      });
      return { userId: existing.id, email, code, reissued: true };
    }

    const [user] = await tx
      .insert(users)
      .values({
        email,
        fullName: input.fullName,
        role: 'admin',
        status: 'pending_verification',
        passwordHash: await hashPassword(randomToken(32)), // unusable until activation
      })
      .returning({ id: users.id });
    const code = await issueOtp(tx, user!.id, 'email_verification');
    await recordAudit(tx, {
      action: 'create',
      entityType: 'user',
      entityId: user!.id,
      userAgent: 'cli:admin:create',
      details: { event: 'bootstrap_admin_created', role: 'admin' },
    });
    return { userId: user!.id, email, code, reissued: false };
  });
}
