/**
 * Integration-test helpers: a real HTTP server on a random port, a small GraphQL client that
 * keeps the refresh cookie, and a database reset between tests.
 */
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import { createApp } from '../app.js';
import { closeDatabase, db } from '../db/client.js';
import { REFRESH_COOKIE } from '../graphql/cookies.js';

export interface GqlResult<T = Record<string, any>> {
  data: T | null;
  errors?: Array<{ message: string; extensions?: { code?: string; reason?: string; field?: string; [k: string]: unknown } }>;
  /** The refresh cookie value from Set-Cookie: string = set, '' = cleared, undefined = untouched. */
  refreshCookie?: string;
  status: number;
}

export interface TestServer {
  url: string;
  gql<T = Record<string, any>>(
    query: string,
    variables?: Record<string, unknown>,
    opts?: { token?: string; refreshCookie?: string },
  ): Promise<GqlResult<T>>;
  close(): Promise<void>;
}

export async function startTestServer(): Promise<TestServer> {
  const { httpServer, apollo } = await createApp();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}/graphql`;

  return {
    url,
    async gql(query, variables, opts = {}) {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (opts.token) headers.authorization = `Bearer ${opts.token}`;
      if (opts.refreshCookie) headers.cookie = `${REFRESH_COOKIE}=${encodeURIComponent(opts.refreshCookie)}`;
      const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ query, variables }) });
      const body = (await res.json()) as GqlResult;
      let refreshCookie: string | undefined;
      for (const c of res.headers.getSetCookie()) {
        if (c.startsWith(`${REFRESH_COOKIE}=`)) {
          const value = decodeURIComponent(c.slice(REFRESH_COOKIE.length + 1).split(';')[0] ?? '');
          refreshCookie = /expires=Thu, 01 Jan 1970/i.test(c) ? '' : value;
        }
      }
      return { data: body.data ?? null, errors: body.errors, refreshCookie, status: res.status } as never;
    },
    async close() {
      await apollo.stop();
      await closeDatabase();
    },
  };
}

/** Empties every table except the append-only audit log (which the trigger protects). */
export async function resetDatabase(): Promise<void> {
  await db.execute(sql`TRUNCATE users, patients, hospitals, pharmacies, medications RESTART IDENTITY CASCADE`);
}

export const firstErrorCode = (r: GqlResult) => r.errors?.[0]?.extensions?.code;
export const firstErrorReason = (r: GqlResult) => r.errors?.[0]?.extensions?.reason;
