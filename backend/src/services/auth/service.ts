import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { patients, sessions, users } from '../../db/schema/index.js';
import { AppError, badInput, unauthenticated } from '../../graphql/errors.js';
import { logger } from '../../lib/logger.js';
import { recordAudit } from '../audit/index.js';
import { nationalIdCrypto } from '../crypto/index.js';
import { InvalidNationalIdError, normalizeNationalId, parseNationalId } from '../crypto/nationalId.js';
import { checkOtp, issueOtp, resendWaitSeconds } from './otp.js';
import { sendOtp } from './otpDelivery.js';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from './password.js';
import {
  type AuthInfo,
  createSession,
  type RequestMeta,
  revokeAllForUser,
  revokeByRefreshToken,
  revokeSessionById,
  rotateRefreshToken,
  type UserRow,
} from './sessions.js';
import { signAccessToken } from './tokens.js';

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

const REGISTRATION_FAILED_MESSAGE =
  'Registration could not be completed. If you already have an account, sign in or reset your password.';

export interface IssuedSession {
  user: UserRow;
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

async function findUserByEmail(email: string): Promise<UserRow | undefined> {
  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizeEmail(email)}`)
    .limit(1);
  return user;
}

async function issueTokens(user: UserRow, session: { id: string; expiresAt: Date }, refreshToken: string): Promise<IssuedSession> {
  const access = await signAccessToken({ userId: user.id, sessionId: session.id, role: user.role });
  return {
    user,
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt,
    refreshToken,
    refreshTokenExpiresAt: session.expiresAt,
  };
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}

// ── Registration ──────────────────────────────────────────────────────────

const RegisterPatientSchema = z.object({
  nationalId: z.string().min(1, 'National ID is required.'),
  email: z.email('Enter a valid email address.').max(254),
  phone: z
    .string()
    .trim()
    .regex(/^\+?\d{8,15}$/, 'Enter a valid phone number.')
    .optional()
    .nullable(),
  password: z.string(),
  firstName: z.string().trim().min(1, 'First name is required.').max(100),
  lastName: z.string().trim().min(1, 'Last name is required.').max(100),
  consentToDataAggregation: z.boolean(),
});
export type RegisterPatientInput = z.input<typeof RegisterPatientSchema>;

/**
 * Patient self-registration (FR1.1). Birth date and gender are read from the National ID.
 * Explicit consent to aggregate records across entities is mandatory (report §3.6).
 * The account stays `pending_verification` until the emailed code is confirmed.
 *
 * If a hospital already registered this National ID (patient row without an account), the
 * new account is linked to it. NOTE: production needs identity proofing for this step.
 */
export async function registerPatient(rawInput: RegisterPatientInput, meta: RequestMeta) {
  const parsed = RegisterPatientSchema.safeParse(rawInput);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw badInput(issue.message, String(issue.path[0] ?? ''));
  }
  const input = parsed.data;
  if (!input.consentToDataAggregation) {
    throw badInput('You must agree to link your medical records across providers to register.', 'consentToDataAggregation');
  }
  const pwProblem = passwordProblem(input.password);
  if (pwProblem) throw badInput(pwProblem, 'password');

  let nid: string;
  let info: ReturnType<typeof parseNationalId>;
  try {
    nid = normalizeNationalId(input.nationalId);
    info = parseNationalId(nid);
  } catch (err) {
    if (err instanceof InvalidNationalIdError) throw badInput('Enter a valid 14-digit National ID.', 'nationalId');
    throw err;
  }

  const email = normalizeEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  const { nationalIdEncrypted, nationalIdHash } = nationalIdCrypto.protect(nid);

  let created: { userId: string; code: string };
  try {
    created = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: patients.id, userId: patients.userId })
        .from(patients)
        .where(eq(patients.nationalIdHash, nationalIdHash))
        .limit(1)
        .for('update');
      if (existing?.userId) throw new AppError('REGISTRATION_FAILED', REGISTRATION_FAILED_MESSAGE);

      const [user] = await tx
        .insert(users)
        .values({
          email,
          phone: input.phone ?? null,
          passwordHash,
          fullName: `${input.firstName} ${input.lastName}`,
          role: 'patient',
          status: 'pending_verification',
        })
        .returning({ id: users.id });

      let patientId: string;
      if (existing) {
        await tx
          .update(patients)
          .set({ userId: user!.id, aggregationConsentAt: new Date() })
          .where(eq(patients.id, existing.id));
        patientId = existing.id;
      } else {
        const [patient] = await tx
          .insert(patients)
          .values({
            userId: user!.id,
            nationalIdEncrypted,
            nationalIdHash,
            firstName: input.firstName,
            lastName: input.lastName,
            dateOfBirth: info.birthDate,
            gender: info.gender,
            phone: input.phone ?? null,
            aggregationConsentAt: new Date(),
          })
          .returning({ id: patients.id });
        patientId = patient!.id;
      }

      const code = await issueOtp(tx, user!.id, 'email_verification');
      await recordAudit(tx, {
        action: 'create',
        entityType: 'user',
        entityId: user!.id,
        actorUserId: user!.id,
        actorRole: 'patient',
        patientId,
        ...meta,
        details: { event: 'patient_registered', linkedExistingRecord: Boolean(existing), consentToDataAggregation: true },
      });
      return { userId: user!.id, code };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('REGISTRATION_FAILED', REGISTRATION_FAILED_MESSAGE);
    throw err;
  }

  await deliverCode(email, created.code);
  return {
    userId: created.userId,
    status: 'pending_verification' as const,
    message: 'We sent a 6-digit verification code to your email. It expires in 10 minutes.',
  };
}

async function deliverCode(email: string, code: string): Promise<void> {
  try {
    await sendOtp({ to: email, purpose: 'email_verification', code });
  } catch (err) {
    // The account exists; the user can ask for a new code.
    logger.error({ err }, 'Failed to deliver verification code');
  }
}

// ── Email verification ────────────────────────────────────────────────────

const INVALID_CODE_MESSAGE = 'That code is not valid. Check it and try again.';

export async function verifyEmail(emailInput: string, code: string, meta: RequestMeta): Promise<IssuedSession> {
  const user = await findUserByEmail(emailInput);
  // Staff accounts are activated with activateAccount, which also sets their password.
  if (!user || user.status !== 'pending_verification' || user.role !== 'patient') {
    throw new AppError('INVALID_CODE', INVALID_CODE_MESSAGE);
  }
  return confirmCodeAndSignIn(user, code, meta, null);
}

/**
 * Staff invited by an admin: confirms the emailed code, sets the person's own password,
 * activates the account and signs in.
 */
export async function activateAccount(emailInput: string, code: string, password: string, meta: RequestMeta): Promise<IssuedSession> {
  const problem = passwordProblem(password);
  if (problem) throw badInput(problem, 'password');
  const user = await findUserByEmail(emailInput);
  if (!user || user.status !== 'pending_verification' || user.role === 'patient') {
    await burnPasswordCheck(password); // same timing whether or not the account exists
    throw new AppError('INVALID_CODE', INVALID_CODE_MESSAGE);
  }
  return confirmCodeAndSignIn(user, code, meta, await hashPassword(password));
}

async function confirmCodeAndSignIn(
  user: UserRow,
  code: string,
  meta: RequestMeta,
  newPasswordHash: string | null,
): Promise<IssuedSession> {
  // The check commits (so wrong guesses are counted) before we decide what to throw.
  const result = await db.transaction(async (tx) => {
    const check = await checkOtp(tx, user.id, 'email_verification', code.trim());
    if (check !== 'ok') return { check };

    const now = new Date();
    const [activated] = await tx
      .update(users)
      .set({ status: 'active', emailVerifiedAt: now, lastLoginAt: now, ...(newPasswordHash ? { passwordHash: newPasswordHash } : {}) })
      .where(eq(users.id, user.id))
      .returning();
    if (!activated) throw new Error('User disappeared during verification');
    const { session, refreshToken } = await createSession(tx, user.id, meta);
    await recordAudit(tx, {
      action: 'login',
      entityType: 'session',
      entityId: session.id,
      actorUserId: user.id,
      actorRole: user.role,
      ...meta,
      details: { method: newPasswordHash ? 'account_activation' : 'email_verification' },
    });
    return { check, issued: { user: activated, session, refreshToken } };
  });

  if (result.check === 'expired') {
    throw new AppError('INVALID_CODE', 'That code has expired. Request a new one.', { reason: 'EXPIRED' });
  }
  if (result.check === 'too_many_attempts') {
    throw new AppError('INVALID_CODE', 'Too many wrong attempts. Request a new code.', { reason: 'TOO_MANY_ATTEMPTS' });
  }
  if (result.check !== 'ok' || !('issued' in result)) {
    throw new AppError('INVALID_CODE', INVALID_CODE_MESSAGE, { reason: 'INVALID' });
  }
  const { issued } = result;
  return issueTokens(issued.user, issued.session, issued.refreshToken);
}

/** Always returns true so it can't be used to find out which emails are registered. */
export async function resendVerificationCode(emailInput: string): Promise<true> {
  const user = await findUserByEmail(emailInput);
  if (!user || user.status !== 'pending_verification') return true;

  const wait = await resendWaitSeconds(db, user.id, 'email_verification');
  if (wait > 0) {
    throw new AppError('RATE_LIMITED', `Please wait ${wait} seconds before requesting another code.`, {
      retryAfterSeconds: wait,
    });
  }
  const code = await db.transaction((tx) => issueOtp(tx, user.id, 'email_verification'));
  await deliverCode(user.email, code);
  return true;
}

// ── Login ─────────────────────────────────────────────────────────────────

const invalidCredentials = () => new AppError('INVALID_CREDENTIALS', 'Incorrect email or password.');

export async function login(emailInput: string, password: string, meta: RequestMeta): Promise<IssuedSession> {
  const user = await findUserByEmail(emailInput);

  if (!user) {
    await burnPasswordCheck(password);
    await recordAudit(db, { action: 'login_failed', entityType: 'user', ...meta, details: { reason: 'unknown_email' } });
    throw invalidCredentials();
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const retryAfterSeconds = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
    throw new AppError(
      'ACCOUNT_LOCKED',
      `Too many failed sign-in attempts. Try again in ${Math.ceil(retryAfterSeconds / 60)} minutes.`,
      { retryAfterSeconds },
    );
  }

  if (!(await verifyPassword(password, user.passwordHash))) {
    // Atomic increment; the 5th failure locks the account and resets the counter.
    const next = sql`${users.failedLoginCount} + 1`;
    await db
      .update(users)
      .set({
        failedLoginCount: sql`CASE WHEN ${next} >= ${MAX_FAILED_LOGINS} THEN 0 ELSE ${next} END`,
        lockedUntil: sql`CASE WHEN ${next} >= ${MAX_FAILED_LOGINS} THEN ${new Date(Date.now() + LOCKOUT_MINUTES * 60_000)}::timestamptz ELSE ${users.lockedUntil} END`,
      })
      .where(eq(users.id, user.id));
    await recordAudit(db, {
      action: 'login_failed',
      entityType: 'user',
      entityId: user.id,
      actorUserId: user.id,
      actorRole: user.role,
      ...meta,
      details: { reason: 'wrong_password' },
    });
    throw invalidCredentials();
  }

  // Status is only revealed to someone who knows the password.
  if (user.status === 'pending_verification') {
    throw new AppError('EMAIL_NOT_VERIFIED', 'Verify your email first. Enter the code we sent you, or request a new one.');
  }
  if (user.status !== 'active') {
    throw new AppError('ACCOUNT_DISABLED', 'This account is disabled. Contact support.');
  }

  return db.transaction(async (tx) => {
    const [fresh] = await tx
      .update(users)
      .set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    const { session, refreshToken } = await createSession(tx, user.id, meta);
    await recordAudit(tx, {
      action: 'login',
      entityType: 'session',
      entityId: session.id,
      actorUserId: user.id,
      actorRole: user.role,
      ...meta,
      details: { method: 'password' },
    });
    return issueTokens(fresh!, session, refreshToken);
  });
}

// ── Refresh and logout ────────────────────────────────────────────────────

export async function refresh(refreshToken: string | undefined, meta: RequestMeta): Promise<IssuedSession> {
  if (!refreshToken) throw unauthenticated('MISSING_TOKEN');
  const result = await rotateRefreshToken(refreshToken, meta);
  if (!result.ok) throw unauthenticated(result.reason);
  return issueTokens(result.user, result.session, result.refreshToken);
}

/** Ends the current session: by access token if valid, otherwise by the refresh cookie. */
export async function logout(auth: AuthInfo | null, refreshToken: string | undefined, meta: RequestMeta): Promise<void> {
  await db.transaction(async (tx) => {
    let userId: string | null = null;
    if (auth) {
      await revokeSessionById(tx, auth.sessionId, 'logout');
      userId = auth.userId;
    } else if (refreshToken) {
      userId = await revokeByRefreshToken(tx, refreshToken, 'logout');
    }
    if (userId) {
      await recordAudit(tx, {
        action: 'logout',
        entityType: 'session',
        entityId: auth?.sessionId ?? null,
        actorUserId: userId,
        actorRole: auth?.role ?? null,
        ...meta,
      });
    }
  });
}

export async function logoutAll(auth: AuthInfo, meta: RequestMeta): Promise<number> {
  return db.transaction(async (tx) => {
    const count = await revokeAllForUser(tx, auth.userId, 'logout_all');
    await recordAudit(tx, {
      action: 'session_revoked',
      entityType: 'user',
      entityId: auth.userId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      ...meta,
      details: { reason: 'logout_all', sessions: count },
    });
    return count;
  });
}

export async function getUser(userId: string): Promise<UserRow | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return user;
}

/** Changes the password after checking the current one; signs out every other session. */
export async function changePassword(auth: AuthInfo, currentPassword: string, newPassword: string, meta: RequestMeta) {
  const problem = passwordProblem(newPassword);
  if (problem) throw badInput(problem, 'newPassword');
  const user = await getUser(auth.userId);
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new AppError('INVALID_CREDENTIALS', 'Your current password is not correct.');
  }
  if (await verifyPassword(newPassword, user.passwordHash)) {
    throw badInput('Choose a password different from your current one.', 'newPassword');
  }
  const passwordHash = await hashPassword(newPassword);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    const others = await tx
      .update(sessions)
      .set({ revokedAt: new Date(), revokeReason: 'password_changed' })
      .where(and(eq(sessions.userId, user.id), ne(sessions.id, auth.sessionId), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });
    await recordAudit(tx, {
      action: 'update',
      entityType: 'user',
      entityId: user.id,
      actorUserId: user.id,
      actorRole: user.role,
      ...meta,
      details: { event: 'password_changed', otherSessionsRevoked: others.length },
    });
  });
  return true;
}
