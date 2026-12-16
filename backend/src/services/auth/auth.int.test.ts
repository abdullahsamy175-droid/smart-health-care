import { desc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/client.js';
import { oneTimeCodes, patients, sessions, users } from '../../db/schema/index.js';
import { firstErrorCode, firstErrorReason, resetDatabase, startTestServer, type TestServer } from '../../test/helpers.js';
import { nationalIdCrypto } from '../crypto/index.js';
import { testOutbox } from './otpDelivery.js';
import { signAccessToken } from './tokens.js';

// ── GraphQL documents ─────────────────────────────────────────────────────
const REGISTER = /* GraphQL */ `
  mutation ($input: RegisterPatientInput!) {
    registerPatient(input: $input) { userId status message }
  }`;
const VERIFY = /* GraphQL */ `
  mutation ($email: String!, $code: String!) {
    verifyEmail(email: $email, code: $code) { accessToken accessTokenExpiresAt user { id email role status emailVerified } }
  }`;
const RESEND = `mutation ($email: String!) { resendVerificationCode(email: $email) }`;
const LOGIN = /* GraphQL */ `
  mutation ($email: String!, $password: String!) {
    login(email: $email, password: $password) { accessToken accessTokenExpiresAt user { id email role status } }
  }`;
const REFRESH = `mutation { refreshSession { accessToken user { id } } }`;
const LOGOUT = `mutation { logout }`;
const LOGOUT_ALL = `mutation { logoutAllSessions }`;
const ME = `query { me { id email fullName role status emailVerified permissions } }`;

// ── Synthetic test data ───────────────────────────────────────────────────
const PASSWORD = 'correct-horse-42';
const NID = '29001010123456'; // synthetic: 1990-01-01, Cairo, male
const baseInput = (over: Record<string, unknown> = {}) => ({
  nationalId: NID,
  email: 'patient@example.test',
  password: PASSWORD,
  firstName: 'Omar',
  lastName: 'Test',
  consentToDataAggregation: true,
  ...over,
});
const lastCodeFor = (email: string) => [...testOutbox].reverse().find((m) => m.to === email)?.code;

let api: TestServer;

beforeAll(async () => {
  api = await startTestServer();
});
afterAll(async () => {
  await api.close();
});
beforeEach(async () => {
  await resetDatabase();
  testOutbox.length = 0;
});

/** Registers and verifies a patient; returns the login session. */
async function activePatient(email = 'patient@example.test', nationalId = NID) {
  const reg = await api.gql(REGISTER, { input: baseInput({ email, nationalId }) });
  expect(reg.errors).toBeUndefined();
  const verified = await api.gql(VERIFY, { email, code: lastCodeFor(email) });
  expect(verified.errors).toBeUndefined();
  return { userId: reg.data!.registerPatient.userId as string, email };
}

async function loginAs(email = 'patient@example.test') {
  const r = await api.gql(LOGIN, { email, password: PASSWORD });
  expect(r.errors).toBeUndefined();
  return { token: r.data!.login.accessToken as string, refresh: r.refreshCookie!, userId: r.data!.login.user.id as string };
}

// ── Registration ──────────────────────────────────────────────────────────
describe('registerPatient', () => {
  it('creates a pending patient account, derives birth date and gender, stores the ID encrypted', async () => {
    const r = await api.gql(REGISTER, { input: baseInput({ nationalId: '2900101-0123456' }) });
    expect(r.errors).toBeUndefined();
    expect(r.data!.registerPatient.status).toBe('pending_verification');

    const [user] = await db.select().from(users);
    expect(user).toMatchObject({ email: 'patient@example.test', role: 'patient', status: 'pending_verification' });
    expect(user!.passwordHash).not.toContain(PASSWORD);

    const [patient] = await db.select().from(patients);
    expect(patient).toMatchObject({ userId: user!.id, dateOfBirth: '1990-01-01', gender: 'male' });
    expect(patient!.aggregationConsentAt).not.toBeNull();
    expect(patient!.nationalIdEncrypted).not.toContain(NID);
    expect(nationalIdCrypto.decrypt(patient!.nationalIdEncrypted)).toBe(NID);

    expect(lastCodeFor('patient@example.test')).toMatch(/^\d{6}$/);
  });

  it.each([
    ['an invalid National ID', { nationalId: '12345' }, 'nationalId'],
    ['a weak password', { password: 'short' }, 'password'],
    ['a password without a number', { password: 'onlyletters-here' }, 'password'],
    ['no consent', { consentToDataAggregation: false }, 'consentToDataAggregation'],
    ['a bad email', { email: 'not-an-email' }, 'email'],
  ])('rejects %s', async (_label, over, field) => {
    const r = await api.gql(REGISTER, { input: baseInput(over) });
    expect(firstErrorCode(r)).toBe('BAD_USER_INPUT');
    expect(r.errors![0]!.extensions!.field).toBe(field);
    expect(await db.$count(users)).toBe(0);
  });

  it('rejects a duplicate email (any letter case) and a duplicate National ID with the same generic error', async () => {
    await api.gql(REGISTER, { input: baseInput() });
    const dupEmail = await api.gql(REGISTER, { input: baseInput({ email: 'PATIENT@Example.TEST', nationalId: '30506152112349' }) });
    const dupNid = await api.gql(REGISTER, { input: baseInput({ email: 'other@example.test' }) });
    expect(firstErrorCode(dupEmail)).toBe('REGISTRATION_FAILED');
    expect(firstErrorCode(dupNid)).toBe('REGISTRATION_FAILED');
    expect(dupEmail.errors![0]!.message).toBe(dupNid.errors![0]!.message);
    expect(await db.$count(users)).toBe(1);
    expect(await db.$count(patients)).toBe(1);
  });

  it('links the account to a record a hospital already created for that National ID', async () => {
    await db.insert(patients).values({
      ...nationalIdCrypto.protect(NID),
      firstName: 'Omar',
      lastName: 'Test',
      dateOfBirth: '1990-01-01',
      gender: 'male',
    });
    const r = await api.gql(REGISTER, { input: baseInput() });
    expect(r.errors).toBeUndefined();
    const all = await db.select().from(patients);
    expect(all).toHaveLength(1);
    expect(all[0]!.userId).toBe(r.data!.registerPatient.userId);
  });
});

// ── Email verification codes ──────────────────────────────────────────────
describe('verifyEmail / resendVerificationCode', () => {
  const email = 'patient@example.test';

  it('cannot log in before verifying', async () => {
    await api.gql(REGISTER, { input: baseInput() });
    const r = await api.gql(LOGIN, { email, password: PASSWORD });
    expect(firstErrorCode(r)).toBe('EMAIL_NOT_VERIFIED');
  });

  it('activates the account, signs in and sets the refresh cookie', async () => {
    await api.gql(REGISTER, { input: baseInput() });
    const r = await api.gql(VERIFY, { email, code: lastCodeFor(email) });
    expect(r.errors).toBeUndefined();
    expect(r.data!.verifyEmail.user).toMatchObject({ status: 'active', emailVerified: true, role: 'patient' });
    expect(r.refreshCookie).toBeTruthy();

    const me = await api.gql(ME, {}, { token: r.data!.verifyEmail.accessToken });
    expect(me.data!.me.email).toBe(email);
    expect(me.data!.me.permissions).toContain('record:read_own');
    expect(me.data!.me.permissions).not.toContain('record:read_patient');
  });

  it('counts wrong codes and locks the code after 5 attempts, even for the right code', async () => {
    await api.gql(REGISTER, { input: baseInput() });
    const good = lastCodeFor(email)!;
    const wrong = good === '000000' ? '111111' : '000000';

    const first = await api.gql(VERIFY, { email, code: wrong });
    expect(firstErrorCode(first)).toBe('INVALID_CODE');
    expect(firstErrorReason(first)).toBe('INVALID');
    const [row] = await db.select().from(oneTimeCodes);
    expect(row!.attempts).toBe(1);

    for (let i = 0; i < 3; i++) await api.gql(VERIFY, { email, code: wrong });
    const fifth = await api.gql(VERIFY, { email, code: wrong });
    expect(firstErrorReason(fifth)).toBe('TOO_MANY_ATTEMPTS');

    const right = await api.gql(VERIFY, { email, code: good });
    expect(firstErrorReason(right)).toBe('TOO_MANY_ATTEMPTS');
  });

  it('rejects an expired code', async () => {
    await api.gql(REGISTER, { input: baseInput() });
    await db.update(oneTimeCodes).set({ expiresAt: sql`now() - interval '1 second'` });
    const r = await api.gql(VERIFY, { email, code: lastCodeFor(email) });
    expect(firstErrorReason(r)).toBe('EXPIRED');
  });

  it('rate-limits resends, and a new code replaces the old one', async () => {
    await api.gql(REGISTER, { input: baseInput() });
    const oldCode = lastCodeFor(email)!;

    const tooSoon = await api.gql(RESEND, { email });
    expect(firstErrorCode(tooSoon)).toBe('RATE_LIMITED');

    await db.update(oneTimeCodes).set({ createdAt: sql`now() - interval '2 minutes'` });
    const resent = await api.gql(RESEND, { email });
    expect(resent.data!.resendVerificationCode).toBe(true);
    const newCode = lastCodeFor(email)!;

    if (newCode !== oldCode) {
      expect(firstErrorCode(await api.gql(VERIFY, { email, code: oldCode }))).toBe('INVALID_CODE');
    }
    expect((await api.gql(VERIFY, { email, code: newCode })).errors).toBeUndefined();
  });

  it('does not reveal whether an email is registered', async () => {
    const r = await api.gql(RESEND, { email: 'nobody@example.test' });
    expect(r.data!.resendVerificationCode).toBe(true);
    expect(testOutbox).toHaveLength(0);
  });
});

// ── Login and lockout ─────────────────────────────────────────────────────
describe('login', () => {
  it('signs in with any letter case of the email', async () => {
    await activePatient();
    const r = await api.gql(LOGIN, { email: '  Patient@EXAMPLE.test ', password: PASSWORD });
    expect(r.errors).toBeUndefined();
    expect(r.data!.login.user.role).toBe('patient');
    expect(r.refreshCookie).toBeTruthy();
  });

  it('gives the same error for an unknown email and a wrong password', async () => {
    await activePatient();
    const unknown = await api.gql(LOGIN, { email: 'nobody@example.test', password: PASSWORD });
    const wrong = await api.gql(LOGIN, { email: 'patient@example.test', password: 'wrong-password-1' });
    expect(firstErrorCode(unknown)).toBe('INVALID_CREDENTIALS');
    expect(firstErrorCode(wrong)).toBe('INVALID_CREDENTIALS');
    expect(unknown.errors![0]!.message).toBe(wrong.errors![0]!.message);
  });

  it('locks the account for 15 minutes after 5 wrong passwords', async () => {
    const { userId } = await activePatient();
    for (let i = 0; i < 5; i++) {
      expect(firstErrorCode(await api.gql(LOGIN, { email: 'patient@example.test', password: `wrong-${i}-xxxxx` }))).toBe(
        'INVALID_CREDENTIALS',
      );
    }
    const locked = await api.gql(LOGIN, { email: 'patient@example.test', password: PASSWORD });
    expect(firstErrorCode(locked)).toBe('ACCOUNT_LOCKED');
    expect(locked.errors![0]!.extensions!.retryAfterSeconds).toBeGreaterThan(14 * 60);

    // After the lock passes, the right password works and the counter resets.
    await db.update(users).set({ lockedUntil: sql`now() - interval '1 second'` }).where(eq(users.id, userId));
    expect((await api.gql(LOGIN, { email: 'patient@example.test', password: PASSWORD })).errors).toBeUndefined();
    const [u] = await db.select().from(users).where(eq(users.id, userId));
    expect(u!.failedLoginCount).toBe(0);
  });
});

// ── Access tokens and the 30-minute idle timeout ──────────────────────────
describe('authenticated requests', () => {
  it('me needs a token', async () => {
    const r = await api.gql(ME);
    expect(firstErrorCode(r)).toBe('UNAUTHENTICATED');
    expect(firstErrorReason(r)).toBe('MISSING_TOKEN');
  });

  it('rejects a forged or malformed token', async () => {
    expect(firstErrorReason(await api.gql(ME, {}, { token: 'not-a-jwt' }))).toBe('INVALID_TOKEN');
  });

  it('rejects an expired access token', async () => {
    await activePatient();
    const { userId } = await loginAs();
    const [session] = await db.select().from(sessions).where(eq(sessions.userId, userId));
    const old = await signAccessToken(
      { userId, sessionId: session!.id, role: 'patient' },
      new Date(Date.now() - 60 * 60_000),
    );
    expect(firstErrorReason(await api.gql(ME, {}, { token: old.token }))).toBe('TOKEN_EXPIRED');
  });

  it('ends a session idle for more than 30 minutes', async () => {
    await activePatient();
    const { token, refresh, userId } = await loginAs();
    await db.update(sessions).set({ lastActivityAt: sql`now() - interval '31 minutes'` }).where(eq(sessions.userId, userId));

    const r = await api.gql(ME, {}, { token });
    expect(firstErrorReason(r)).toBe('SESSION_IDLE_TIMEOUT');
    // The session is now revoked, so the refresh token is dead too.
    expect(firstErrorReason(await api.gql(REFRESH, {}, { refreshCookie: refresh }))).toBe('SESSION_REVOKED');
  });

  it('refresh also enforces the idle timeout', async () => {
    await activePatient();
    const { refresh, userId } = await loginAs();
    await db.update(sessions).set({ lastActivityAt: sql`now() - interval '31 minutes'` }).where(eq(sessions.userId, userId));
    const r = await api.gql(REFRESH, {}, { refreshCookie: refresh });
    expect(firstErrorReason(r)).toBe('SESSION_IDLE_TIMEOUT');
    expect(r.refreshCookie).toBe(''); // cookie cleared
  });

  it('activity keeps the session alive', async () => {
    await activePatient();
    const { token, userId } = await loginAs();
    await db.update(sessions).set({ lastActivityAt: sql`now() - interval '29 minutes'` }).where(eq(sessions.userId, userId));
    expect((await api.gql(ME, {}, { token })).errors).toBeUndefined();
    // The user has two sessions (email verification + login); the one used must be refreshed.
    const [s] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .orderBy(desc(sessions.lastActivityAt))
      .limit(1);
    expect(Date.now() - s!.lastActivityAt.getTime()).toBeLessThan(10_000);
  });

  it('rejects requests once the account is suspended', async () => {
    const { userId } = await activePatient();
    const { token, refresh } = await loginAs();
    await db.update(users).set({ status: 'suspended' }).where(eq(users.id, userId));
    expect(firstErrorReason(await api.gql(ME, {}, { token }))).toBe('ACCOUNT_DISABLED');
    expect(firstErrorReason(await api.gql(REFRESH, {}, { refreshCookie: refresh }))).toBe('ACCOUNT_DISABLED');
  });
});

// ── Refresh rotation and revocation ───────────────────────────────────────
describe('refreshSession', () => {
  it('needs the refresh cookie', async () => {
    expect(firstErrorReason(await api.gql(REFRESH))).toBe('MISSING_TOKEN');
  });

  it('rotates: new access token and new refresh cookie; the old pair stops working', async () => {
    await activePatient();
    const first = await loginAs();
    const r = await api.gql(REFRESH, {}, { refreshCookie: first.refresh });
    expect(r.errors).toBeUndefined();
    expect(r.refreshCookie).toBeTruthy();
    expect(r.refreshCookie).not.toBe(first.refresh);

    expect((await api.gql(ME, {}, { token: r.data!.refreshSession.accessToken })).errors).toBeUndefined();
    expect(firstErrorReason(await api.gql(ME, {}, { token: first.token }))).toBe('SESSION_REVOKED');
  });

  it('detects reuse of an old refresh token and revokes the whole session family', async () => {
    await activePatient();
    const first = await loginAs();
    const second = await api.gql(REFRESH, {}, { refreshCookie: first.refresh });

    // Someone replays the first (already rotated) token...
    expect(firstErrorReason(await api.gql(REFRESH, {}, { refreshCookie: first.refresh }))).toBe('SESSION_REVOKED');
    // ...so the legitimate newer token and its access token are cut off as well.
    expect(firstErrorReason(await api.gql(REFRESH, {}, { refreshCookie: second.refreshCookie }))).toBe('SESSION_REVOKED');
    expect(firstErrorReason(await api.gql(ME, {}, { token: second.data!.refreshSession.accessToken }))).toBe(
      'SESSION_REVOKED',
    );
    const reasons = (await db.select({ r: sessions.revokeReason }).from(sessions)).map((s) => s.r);
    expect(reasons).toContain('reuse_detected');
  });

  it('stops at the absolute session lifetime', async () => {
    await activePatient();
    const { refresh, userId } = await loginAs();
    await db.update(sessions).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(sessions.userId, userId));
    expect(firstErrorReason(await api.gql(REFRESH, {}, { refreshCookie: refresh }))).toBe('SESSION_EXPIRED');
  });
});

// ── Logout ────────────────────────────────────────────────────────────────
describe('logout', () => {
  it('revokes the session and clears the cookie', async () => {
    await activePatient();
    const { token, refresh } = await loginAs();
    const r = await api.gql(LOGOUT, {}, { token, refreshCookie: refresh });
    expect(r.data!.logout).toBe(true);
    expect(r.refreshCookie).toBe('');
    expect(firstErrorReason(await api.gql(ME, {}, { token }))).toBe('SESSION_REVOKED');
    expect(firstErrorReason(await api.gql(REFRESH, {}, { refreshCookie: refresh }))).toBe('SESSION_REVOKED');
  });

  it('works with only the refresh cookie (access token already expired)', async () => {
    await activePatient();
    const { token, refresh } = await loginAs();
    await api.gql(LOGOUT, {}, { refreshCookie: refresh });
    expect(firstErrorReason(await api.gql(ME, {}, { token }))).toBe('SESSION_REVOKED');
  });

  it('logoutAllSessions ends every device', async () => {
    await activePatient();
    const laptop = await loginAs();
    const phone = await loginAs();
    expect((await api.gql(LOGOUT_ALL, {}, { token: laptop.token })).data!.logoutAllSessions).toBe(true);
    expect(firstErrorReason(await api.gql(ME, {}, { token: phone.token }))).toBe('SESSION_REVOKED');
    expect(firstErrorReason(await api.gql(REFRESH, {}, { refreshCookie: phone.refresh }))).toBe('SESSION_REVOKED');
  });
});
