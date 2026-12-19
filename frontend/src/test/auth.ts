import { vi } from 'vitest';
import type { AuthPayloadFieldsFragment, Role } from '../gql/graphql';
import { clearSignOutReason, endSession } from '../auth/session';

/** Seed accounts (backend/src/seed/demo.ts), as the API returns them after sign-in. */
const PEOPLE: Record<Role, { email: string; fullName: string }> = {
  patient: { email: 'sara.ali@demo.test', fullName: 'Sara Ali' },
  doctor: { email: 'dr.karim@demo.test', fullName: 'Dr Karim Fathy' },
  pharmacist: { email: 'omar.pharm@demo.test', fullName: 'Omar Farouk' },
  hospital_staff: { email: 'mona.records@demo.test', fullName: 'Mona Records' },
  admin: { email: 'admin@demo.test', fullName: 'Hana Mostafa' },
};

export function authPayload(role: Role = 'patient', token = `token-${role}`, ttlMs = 15 * 60_000): AuthPayloadFieldsFragment {
  return {
    __typename: 'AuthPayload',
    accessToken: token,
    accessTokenExpiresAt: new Date(Date.now() + ttlMs).toISOString(),
    user: { __typename: 'User', id: `user-${role}`, role, permissions: [], ...PEOPLE[role] },
  } as AuthPayloadFieldsFragment;
}

export interface FetchCall {
  operationName: string;
  authorization?: string;
}

/**
 * Replaces fetch for the session module's own requests (refresh and logout). `respond` gets the
 * operation name and returns the JSON body; every call is recorded.
 */
export function mockAuthFetch(respond: (operationName: string) => unknown) {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      const { operationName } = JSON.parse(String(init.body)) as { operationName: string };
      const headers = init.headers as Record<string, string>;
      calls.push({ operationName, authorization: headers.authorization });
      return new Response(JSON.stringify(respond(operationName)), { headers: { 'content-type': 'application/json' } });
    }),
  );
  return calls;
}

export const unauthenticated = (reason: string) => ({
  data: null,
  errors: [{ message: 'You need to sign in again.', extensions: { code: 'UNAUTHENTICATED', reason } }],
});

/** Each test starts signed out, with no leftover sign-out message. */
export function resetSession() {
  endSession('signed_out');
  clearSignOutReason();
  vi.unstubAllGlobals();
}
