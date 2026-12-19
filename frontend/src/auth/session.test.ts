import { afterEach, describe, expect, it } from 'vitest';
import { authPayload, mockAuthFetch, resetSession, unauthenticated } from '../test/auth';
import { getSession, getSignOutReason, refreshSession, signOut, startSession } from './session';

afterEach(resetSession);

describe('refreshSession', () => {
  it('restores the session from the refresh cookie', async () => {
    const calls = mockAuthFetch(() => ({ data: { refreshSession: authPayload('doctor', 'fresh') } }));
    const result = await refreshSession();
    expect(result.ok).toBe(true);
    expect(getSession()?.user.fullName).toBe('Dr Karim Fathy');
    expect(getSession()?.accessToken).toBe('fresh');
    expect(calls).toEqual([{ operationName: 'RefreshSession', authorization: undefined }]);
  });

  it('shares one request between callers', async () => {
    const calls = mockAuthFetch(() => ({ data: { refreshSession: authPayload() } }));
    await Promise.all([refreshSession(), refreshSession(), refreshSession()]);
    expect(calls).toHaveLength(1);
  });

  it('treats a missing cookie as "nobody signed in", with nothing to explain', async () => {
    mockAuthFetch(() => unauthenticated('MISSING_TOKEN'));
    expect(await refreshSession()).toEqual({ ok: false, reason: 'none' });
    expect(getSignOutReason()).toBeNull();
  });

  it('ends the session with the server’s reason', async () => {
    startSession(authPayload());
    mockAuthFetch(() => unauthenticated('SESSION_IDLE_TIMEOUT'));
    expect(await refreshSession()).toEqual({ ok: false, reason: 'idle' });
    expect(getSession()).toBeNull();
    expect(getSignOutReason()).toBe('idle');
  });

  it('keeps the session when the server is unreachable', async () => {
    startSession(authPayload());
    mockAuthFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    await expect(refreshSession()).rejects.toThrow();
    expect(getSession()).not.toBeNull();
  });
});

describe('signOut', () => {
  it('forgets the session at once and tells the server', async () => {
    startSession(authPayload('patient', 'abc'));
    const calls = mockAuthFetch(() => ({ data: { logout: true } }));
    const done = signOut();
    expect(getSession()).toBeNull();
    await done;
    expect(calls).toEqual([{ operationName: 'Logout', authorization: 'Bearer abc' }]);
    expect(getSignOutReason()).toBe('signed_out');
  });
});
