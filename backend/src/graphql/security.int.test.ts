/**
 * Phase 6.2 – OWASP checks on the running API: rate limits, request size and depth limits,
 * CSRF and batching protection, security headers, CORS, cookie flags and the single clock.
 * See docs/SECURITY.md for what each check stands for.
 */
import { getIntrospectionQuery } from 'graphql';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { consents } from '../db/schema/index.js';
import { RATE_RULES, setRateLimitsEnabled } from '../lib/rateLimit.js';
import { buildWorld, type World } from '../test/fixtures.js';
import { firstErrorCode, resetDatabase, startTestServer, type TestServer } from '../test/helpers.js';
import { GRAPHQL_LIMITS } from './limits.js';

let api: TestServer;
let w: World;
beforeAll(async () => {
  api = await startTestServer();
  await resetDatabase();
  w = await buildWorld(api);
});
afterAll(async () => {
  setRateLimitsEnabled(false);
  await api.close();
});
afterEach(() => setRateLimitsEnabled(false));

const LOGIN = `mutation($e: String!, $p: String!) { login(email: $e, password: $p) { accessToken } }`;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  fetch(api.url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('rate limits (A07 authentication failures, A06 insecure design)', () => {
  it('stops password guessing from one address, then lets the person try again later', async () => {
    setRateLimitsEnabled(true);
    const { max } = RATE_RULES.signIn;
    for (let i = 0; i < max; i++) {
      const r = await api.gql(LOGIN, { e: `nobody${i}@example.test`, p: 'wrong-password-1' });
      expect(firstErrorCode(r)).toBe('INVALID_CREDENTIALS');
    }
    const blocked = await api.gql(LOGIN, { e: w.docA.email, p: 'synthetic-pass-123' });
    expect(firstErrorCode(blocked)).toBe('RATE_LIMITED');
    expect(blocked.errors![0]!.extensions!.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.errors![0]!.message).toMatch(/wait \d+ seconds/);
    // A new window (here: limits reset) lets the right password through.
    setRateLimitsEnabled(true);
    expect((await api.gql(LOGIN, { e: w.docA.email, p: 'synthetic-pass-123' })).data?.login.accessToken).toBeTruthy();
  });

  it('counts every alias, so one request cannot carry many tries', async () => {
    setRateLimitsEnabled(true);
    // Aliased logins run one after another and the first wrong password ends the request
    // (login can't be null), so each request carries at most one failed guess.
    const logins = Array.from({ length: 5 }, (_, i) => `a${i}: login(email: "x${i}@example.test", password: "wrong-password-1") { accessToken }`);
    expect((await api.gql(`mutation { ${logins.join(' ')} }`)).errors!.map((e) => e.extensions?.code)).toEqual(['INVALID_CREDENTIALS']);

    // Queries run side by side, so each alias is a separate try and counts against the limit.
    const scans = (from: number) => `{ ${Array.from({ length: 20 }, (_, i) => `s${from + i}: emergencyCard(token: "made-up-${from + i}") { firstName }`).join(' ')} }`;
    const first = await api.gql(scans(0));
    expect(first.errors).toBeUndefined();
    const second = await api.gql(scans(20));
    const limited = second.errors!.filter((e) => e.extensions?.code === 'RATE_LIMITED');
    expect(limited).toHaveLength(40 - RATE_RULES.emergencyCard.max);
  });

  it('limits scans of emergency cards from one address', async () => {
    setRateLimitsEnabled(true);
    const SCAN = `query($t: String!) { emergencyCard(token: $t) { firstName } }`;
    for (let i = 0; i < RATE_RULES.emergencyCard.max; i++) {
      expect((await api.gql(SCAN, { t: `made-up-${i}` })).data?.emergencyCard).toBeNull();
    }
    expect(firstErrorCode(await api.gql(SCAN, { t: 'one-more' }))).toBe('RATE_LIMITED');
  });

  it('limits National ID look-ups per signed-in user, not per address', async () => {
    setRateLimitsEnabled(true);
    const FIND = `query($n: String!) { findPatient(nationalId: $n) { found } }`;
    for (let i = 0; i < RATE_RULES.lookup.max; i++) {
      expect(firstErrorCode(await api.gql(FIND, { n: '29001010199910' }, { token: w.docA.token }))).toBeUndefined();
    }
    expect(firstErrorCode(await api.gql(FIND, { n: '29001010199910' }, { token: w.docA.token }))).toBe('RATE_LIMITED');
    // Another clinician on the same network is not affected.
    expect(firstErrorCode(await api.gql(FIND, { n: '29001010199910' }, { token: w.staff.token }))).toBeUndefined();
  });

  it('limits uploads with HTTP 429 and Retry-After', async () => {
    setRateLimitsEnabled(true);
    const upload = () =>
      fetch(`${api.url.replace('/graphql', '')}/api/files?patientId=${w.p1}&category=labs`, {
        method: 'POST',
        headers: { authorization: `Bearer ${w.staff.token}`, 'content-type': 'application/pdf' },
        body: Buffer.from('%PDF-1.4 synthetic'),
      });
    for (let i = 0; i < RATE_RULES.upload.max; i++) expect((await upload()).status).not.toBe(429);
    const limited = await upload();
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('request limits (A06 insecure design: resource exhaustion)', () => {
  it(`refuses queries nested more than ${GRAPHQL_LIMITS.maxDepth} levels`, async () => {
    let nested = 'id';
    for (let i = 0; i < GRAPHQL_LIMITS.maxDepth + 1; i++) nested = `f${i} { ${nested} }`;
    const r = await api.gql(`{ me { ${nested} } }`, {}, { token: w.patient1.token });
    expect(r.errors?.map((e) => e.message)).toContainEqual(expect.stringMatching(/nested \d+ levels deep; the limit is 10/));
  });

  it(`refuses more than ${GRAPHQL_LIMITS.maxRootFields} top-level fields`, async () => {
    const many = Array.from({ length: GRAPHQL_LIMITS.maxRootFields + 1 }, (_, i) => `h${i}: health { status }`).join(' ');
    const r = await api.gql(`{ ${many} }`);
    expect(r.data).toBeNull();
    expect(r.errors![0]!.message).toMatch(/asks for 21 things at once/);
    // At the limit is fine.
    const ok = await api.gql(`{ ${Array.from({ length: GRAPHQL_LIMITS.maxRootFields }, (_, i) => `h${i}: health { status }`).join(' ')} }`);
    expect(ok.errors).toBeUndefined();
  });

  it(`refuses documents over ${GRAPHQL_LIMITS.maxTokens} tokens before doing any work`, async () => {
    const r = await api.gql(`{ health { ${'status '.repeat(GRAPHQL_LIMITS.maxTokens)} } }`);
    expect(r.errors![0]!.message).toMatch(/more than 2000 tokens/);
  });

  it('still allows the standard introspection query in development', async () => {
    const r = await api.gql(getIntrospectionQuery());
    expect(r.errors).toBeUndefined();
    expect(r.data!.__schema.queryType.name).toBe('Query');
  });

  it('refuses batched requests', async () => {
    const res = await post([{ query: '{ health { status } }' }, { query: '{ health { status } }' }]);
    expect(res.status).toBe(400);
  });
});

describe('CSRF, headers and CORS (A02 security misconfiguration)', () => {
  it('blocks simple cross-site requests (CSRF prevention)', async () => {
    // A GET without a JSON content type or preflight header is what a cross-site <img> or form sends.
    const res = await fetch(`${api.url}?query=${encodeURIComponent('{ health { status } }')}`);
    expect(res.status).toBe(400);
    expect(await res.text()).toMatch(/CSRF/i);
  });

  it('sends the security headers and hides the framework', async () => {
    const res = await post({ query: '{ health { status } }' });
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('strict-transport-security')).toMatch(/max-age=\d+/);
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('answers cross-origin calls only from the app’s own origin', async () => {
    const own = await post({ query: '{ health { status } }' }, { origin: 'http://localhost:5173' });
    expect(own.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(own.headers.get('access-control-allow-credentials')).toBe('true');
    const evil = await post({ query: '{ health { status } }' }, { origin: 'https://evil.example' });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('keeps the refresh token in an httpOnly, SameSite=Strict cookie scoped to /graphql', async () => {
    const res = await post({ query: LOGIN, variables: { e: w.pharm.email, p: 'synthetic-pass-123' } });
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith('shc_rt='))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/graphql/i);
    // The token itself never appears in the response body.
    const body = await res.text();
    expect(body).not.toContain(cookie.split(';')[0]!.slice('shc_rt='.length));
  });
});

describe('one clock (A08 data integrity)', () => {
  it('stamps new rows with the API server’s time', async () => {
    const before = Date.now();
    const r = await api.gql(
      `mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id } }`,
      { i: { granteeType: 'doctor', granteeId: w.doctorAId, scopes: ['diagnoses'] } },
      { token: w.patient1.token },
    );
    const after = Date.now();
    const [row] = await db.select({ grantedAt: consents.grantedAt }).from(consents).where(eq(consents.id, r.data!.grantConsent.id));
    expect(row!.grantedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(row!.grantedAt.getTime()).toBeLessThanOrEqual(after);
  });
});
