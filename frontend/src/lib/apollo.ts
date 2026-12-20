import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';
import { from, mergeMap, of, type Observable } from 'rxjs';
import { endSession, getSession, noteServerTouch, reasonFromServer, refreshSession } from '../auth/session';

/**
 * A record has no id of its own: it is one patient's, so patientId identifies it. Without this,
 * the doctor's "what may I see" query and the record query (different fields of the same
 * patientRecord) would replace each other in the cache and refetch in a loop.
 */
export function createCache() {
  return new InMemoryCache({
    typePolicies: {
      PatientRecord: { keyFields: ['patientId'] },
      Demographics: { keyFields: ['patientId'] },
    },
  });
}

/** Sign-in operations carry no access token (and must not trigger a refresh). */
const PUBLIC_OPERATIONS = new Set(['Login', 'RefreshSession', 'RegisterPatient', 'VerifyEmail', 'ResendVerificationCode', 'ActivateAccount', 'Health']);

/** A token this close to expiry is refreshed before the request rather than after a failure. */
const REFRESH_MARGIN_MS = 30_000;

/** Failures a fresh token can fix (it expired, or another tab rotated the session). */
const RETRYABLE = new Set(['TOKEN_EXPIRED', 'SESSION_REVOKED', 'INVALID_TOKEN']);

type Result = ApolloLink.Result;

function unauthenticatedReason(result: Result): string | undefined {
  const error = result.errors?.find((e) => e.extensions?.code === 'UNAUTHENTICATED');
  return error ? String(error.extensions?.reason ?? 'INVALID_TOKEN') : undefined;
}

async function ensureFreshToken(): Promise<void> {
  const session = getSession();
  if (session && session.expiresAt - Date.now() < REFRESH_MARGIN_MS) await refreshSession();
}

/**
 * Adds "Authorization: Bearer <token>", refreshes a token about to expire, and retries once
 * when the server says the token is stale. Any other refusal ends the session with its reason.
 */
export const authLink = new ApolloLink((operation, forward) => {
  if (PUBLIC_OPERATIONS.has(operation.operationName ?? '')) return forward(operation);

  const attempt = (retried: boolean): Observable<Result> =>
    from(ensureFreshToken()).pipe(
      mergeMap(() => {
        const token = getSession()?.accessToken;
        operation.setContext(({ headers = {} }: { headers?: Record<string, string> }) => ({
          headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
        }));
        return forward(operation);
      }),
      mergeMap((result) => {
        const reason = unauthenticatedReason(result);
        if (!reason) {
          if (getSession()) noteServerTouch();
          return of(result);
        }
        if (!retried && getSession() && RETRYABLE.has(reason)) {
          return from(refreshSession()).pipe(mergeMap((refreshed) => (refreshed.ok ? attempt(true) : of(result))));
        }
        if (getSession()) endSession(reasonFromServer(reason));
        return of(result);
      }),
    );

  return attempt(false);
});

/**
 * One client for the whole app. /graphql is same-origin (Vite proxies it in development), so the
 * httpOnly refresh cookie travels with requests.
 */
export function createApolloClient(uri = '/graphql') {
  return new ApolloClient({
    link: ApolloLink.from([authLink, new HttpLink({ uri, credentials: 'same-origin' })]),
    cache: createCache(),
  });
}
