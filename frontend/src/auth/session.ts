import { print, type DocumentNode } from 'graphql';
import type { AuthPayloadFieldsFragment, Role } from '../gql/graphql';
import { LogoutMutation, RefreshSessionMutation } from './documents';

/*
 * The signed-in session, kept in memory only.
 *
 * - The access token (15 minutes) lives in this module, never in localStorage, so a script
 *   injected into the page can't read a stored copy and it disappears with the tab.
 * - The refresh token is an httpOnly cookie the page can't read at all; `refreshSession()`
 *   trades it for a new access token (after a reload, or shortly before the token expires).
 * - Every refresh rotates the cookie and ends the old session on the server, so tabs share one
 *   refresh at a time (Web Locks) and tell each other about the result (BroadcastChannel).
 */

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  permissions: string[];
}

export interface Session {
  accessToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  user: SessionUser;
}

/** Why the last session ended; the sign-in page explains it. */
export type SignOutReason = 'signed_out' | 'idle' | 'expired' | 'revoked' | 'disabled';

export type RefreshResult = { ok: true; session: Session } | { ok: false; reason: SignOutReason | 'none' };

const GRAPHQL_URI = '/graphql';
const CHANNEL = 'shc-auth';
const LOCK = 'shc-auth-refresh';

let current: Session | null = null;
let lastReason: SignOutReason | null = null;
let lastServerTouch = 0;
const listeners = new Set<() => void>();

type Message = { type: 'session'; session: Session } | { type: 'signed-out'; reason: SignOutReason };
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
channel?.addEventListener('message', (event: MessageEvent<Message>) => {
  if (event.data.type === 'session') apply(event.data.session, false);
  else end(event.data.reason, false);
});

function notify() {
  for (const listener of listeners) listener();
}

function apply(session: Session, broadcast = true) {
  current = session;
  lastReason = null;
  lastServerTouch = Date.now();
  if (broadcast) channel?.postMessage({ type: 'session', session } satisfies Message);
  notify();
}

function end(reason: SignOutReason, broadcast = true) {
  if (!current && lastReason) return;
  current = null;
  lastReason = reason;
  if (broadcast) channel?.postMessage({ type: 'signed-out', reason } satisfies Message);
  notify();
}

export const getSession = () => current;
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Store the session a sign-in mutation returned. */
export function startSession(payload: AuthPayloadFieldsFragment): Session {
  const session = toSession(payload);
  apply(session);
  return session;
}

/** End the session here and in other tabs (the caller tells the server, see `signOut`). */
export const endSession = (reason: SignOutReason) => end(reason);

/** Why the user was last signed out (null once someone signs in, or after `clearSignOutReason`). */
export const getSignOutReason = () => lastReason;
export const clearSignOutReason = () => {
  lastReason = null;
};

/** When the server last saw this session (any successful request). The idle check uses it. */
export const noteServerTouch = () => {
  lastServerTouch = Date.now();
};
export const getLastServerTouch = () => lastServerTouch;

/** Maps the server's reason (extensions.reason on UNAUTHENTICATED) to what we tell the user. */
export function reasonFromServer(reason: unknown): SignOutReason {
  switch (reason) {
    case 'SESSION_IDLE_TIMEOUT':
      return 'idle';
    case 'ACCOUNT_DISABLED':
      return 'disabled';
    case 'SESSION_REVOKED':
      return 'revoked';
    default:
      return 'expired';
  }
}

let inflight: Promise<RefreshResult> | null = null;

/**
 * Trade the refresh cookie for a new access token. Concurrent calls share one request.
 * Throws only when the server can't be reached (being offline is not a reason to sign out).
 */
export function refreshSession(): Promise<RefreshResult> {
  const before = current?.accessToken;
  inflight ??= withLock(async () => {
    // Another tab refreshed (or signed in) while we waited for the lock: its broadcast already
    // landed. Refreshing again would rotate the session under that tab's feet for nothing.
    if (current && current.accessToken !== before) return { ok: true, session: current } as const;
    const body = await post(RefreshSessionMutation as DocumentNode, 'RefreshSession');
    const payload = (body.data as { refreshSession?: AuthPayloadFieldsFragment } | undefined)?.refreshSession;
    if (payload) return { ok: true, session: startSession(payload) } as const;
    const error = body.errors?.[0];
    if (error?.extensions?.code === 'UNAUTHENTICATED') {
      // No cookie at all just means nobody is signed in on this browser.
      if (error.extensions.reason === 'MISSING_TOKEN') {
        current = null;
        notify();
        return { ok: false, reason: 'none' } as const;
      }
      const reason = reasonFromServer(error.extensions.reason);
      end(reason);
      return { ok: false, reason } as const;
    }
    throw new Error(error?.message ?? 'Refresh failed');
  }).finally(() => {
    inflight = null;
  });
  return inflight;
}

/** Sign out: tell the server (best effort), then forget the session everywhere. */
export async function signOut(reason: SignOutReason = 'signed_out'): Promise<void> {
  const token = current?.accessToken;
  end(reason);
  try {
    await post(LogoutMutation as DocumentNode, 'Logout', token);
  } catch {
    // Offline: the server session still expires by itself (30 minutes idle).
  }
}

function toSession(payload: AuthPayloadFieldsFragment): Session {
  return {
    accessToken: payload.accessToken,
    expiresAt: Date.parse(payload.accessTokenExpiresAt),
    user: { ...payload.user, permissions: [...payload.user.permissions] },
  };
}

interface GraphQLBody {
  data?: unknown;
  errors?: { message: string; extensions?: { code?: string; reason?: string } }[];
}

async function post(document: DocumentNode, operationName: string, token?: string): Promise<GraphQLBody> {
  const response = await fetch(GRAPHQL_URI, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query: print(document), operationName }),
  });
  return (await response.json()) as GraphQLBody;
}

function withLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? (locks.request(LOCK, task) as Promise<T>) : task();
}
