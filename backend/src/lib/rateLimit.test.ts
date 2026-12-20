import { afterEach, describe, expect, it } from 'vitest';
import { hit, RATE_RULES, setRateLimitsEnabled } from './rateLimit.js';

afterEach(() => setRateLimitsEnabled(false));

describe('rate limiter', () => {
  it('allows max calls per window, then says how long to wait, then opens again', () => {
    setRateLimitsEnabled(true);
    const t0 = 1_000_000;
    const { max, windowSeconds } = RATE_RULES.signIn;
    for (let i = 0; i < max; i++) expect(hit('signIn', 'ip:a', t0 + i)).toBe(0);
    expect(hit('signIn', 'ip:a', t0 + 1000)).toBe(windowSeconds - 1);
    // Someone else, or another rule, has their own count.
    expect(hit('signIn', 'ip:b', t0 + 1000)).toBe(0);
    expect(hit('refresh', 'ip:a', t0 + 1000)).toBe(0);
    // The next window starts fresh.
    expect(hit('signIn', 'ip:a', t0 + windowSeconds * 1000)).toBe(0);
  });

  it('never blocks while switched off', () => {
    setRateLimitsEnabled(false);
    for (let i = 0; i < 100; i++) expect(hit('upload', 'user:x')).toBe(0);
  });

  it('forgets old windows so memory stays bounded', () => {
    setRateLimitsEnabled(true);
    const t0 = 5_000_000;
    for (let i = 0; i < 1000; i++) hit('lookup', `user:${i}`, t0);
    // Well after every window has ended, a sweep runs and old keys start from zero.
    expect(hit('lookup', 'user:1', t0 + 10 * 60_000)).toBe(0);
  });
});
