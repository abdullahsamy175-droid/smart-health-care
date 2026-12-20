/**
 * Request rate limits (Phase 6.2, OWASP A07 / A06).
 *
 * A fixed window per key, kept in memory. Fine for one API server; with several servers each
 * counts on its own, so the effective limit is that many times higher (a shared store such as
 * Redis would be the next step, see docs/SECURITY.md).
 *
 * Keys are `<rule>:<who>`, where who is the signed-in user's id, or the client's IP address for
 * calls made before signing in. Limits count each call to a field, so sending one operation many
 * times under different aliases in one request is counted many times.
 */
import { env } from '../config/env.js';
import { AppError } from '../graphql/errors.js';

export interface RateRule {
  /** Calls allowed per window. */
  max: number;
  windowSeconds: number;
}

/** The limits. Generous for people, tight for scripts. */
export const RATE_RULES = {
  /** Password and code checks, per IP (each account also locks after 5 wrong passwords). */
  signIn: { max: 20, windowSeconds: 60 },
  /** Creating accounts and sending codes by email, per IP. */
  signUp: { max: 10, windowSeconds: 600 },
  /** Refreshing a session, per IP. The app refreshes every 15 minutes per tab. */
  refresh: { max: 60, windowSeconds: 60 },
  /** Opening an emergency card without signing in, per IP. */
  emergencyCard: { max: 30, windowSeconds: 60 },
  /** Looking up a patient by National ID or a prescription by code, per user. */
  lookup: { max: 60, windowSeconds: 60 },
  /** Uploading files, per user. */
  upload: { max: 30, windowSeconds: 60 },
} as const satisfies Record<string, RateRule>;

export type RateRuleName = keyof typeof RATE_RULES;

const state = {
  enabled: env.RATE_LIMITS === 'on',
  windows: new Map<string, { count: number; resetAt: number }>(),
  lastSweep: 0,
};

/** Turn limits on or off (tests and the end-to-end server, which sign in many times a minute). */
export function setRateLimitsEnabled(on: boolean): void {
  state.enabled = on;
  state.windows.clear();
}

/** Seconds to wait if this call is over the limit, otherwise 0 (and the call is counted). */
export function hit(rule: RateRuleName, who: string, now = Date.now()): number {
  if (!state.enabled) return 0;
  const { max, windowSeconds } = RATE_RULES[rule];
  // Drop expired windows now and then so the map can't grow without bound.
  if (now - state.lastSweep > 60_000) {
    for (const [k, w] of state.windows) if (w.resetAt <= now) state.windows.delete(k);
    state.lastSweep = now;
  }
  const key = `${rule}:${who}`;
  let w = state.windows.get(key);
  if (!w || w.resetAt <= now) {
    w = { count: 0, resetAt: now + windowSeconds * 1000 };
    state.windows.set(key, w);
  }
  if (w.count >= max) return Math.max(1, Math.ceil((w.resetAt - now) / 1000));
  w.count++;
  return 0;
}

/** Throws RATE_LIMITED (with retryAfterSeconds) when over the limit. */
export function enforce(rule: RateRuleName, who: string): void {
  const wait = hit(rule, who);
  if (wait > 0) {
    throw new AppError('RATE_LIMITED', `Too many attempts. Please wait ${wait} seconds and try again.`, { retryAfterSeconds: wait });
  }
}
