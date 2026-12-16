import type { Request, Response } from 'express';
import { isProduction } from '../config/env.js';

/**
 * The refresh token lives only in an httpOnly cookie: page scripts can't read it, so an XSS
 * bug can't steal a long-lived credential. It is sent only to /graphql.
 * (The mobile app in Phase 8 will get the token in the response body instead.)
 */
export const REFRESH_COOKIE = 'shc_rt';
const COOKIE_PATH = '/graphql';

export function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: COOKIE_PATH,
    expires: expiresAt,
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: isProduction, sameSite: 'strict', path: COOKIE_PATH });
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
