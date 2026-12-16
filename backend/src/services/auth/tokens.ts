import { errors, jwtVerify, SignJWT } from 'jose';
import { env } from '../../config/env.js';
import type { AuthFailureReason } from '../../graphql/errors.js';

const ISSUER = 'smart-healthcare';
const AUDIENCE = 'smart-healthcare-api';
const secret = new TextEncoder().encode(env.JWT_SECRET);

export type Role = 'patient' | 'doctor' | 'hospital_staff' | 'pharmacist' | 'admin';

export interface AccessClaims {
  userId: string;
  sessionId: string;
  role: Role;
}

/**
 * Short-lived access token (JWT, HS256). It names the session (`sid`), and every request
 * re-checks that session in the database, so logout and the idle timeout apply at once.
 */
export async function signAccessToken(claims: AccessClaims, now = new Date()): Promise<{ token: string; expiresAt: Date }> {
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + env.ACCESS_TOKEN_TTL_MINUTES * 60;
  const token = await new SignJWT({ sid: claims.sessionId, role: claims.role })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(secret);
  return { token, expiresAt: new Date(exp * 1000) };
}

export type VerifyResult = { ok: true; claims: AccessClaims } | { ok: false; reason: AuthFailureReason };

export async function verifyAccessToken(token: string): Promise<VerifyResult> {
  try {
    const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
    const { sub, sid, role } = payload;
    if (typeof sub !== 'string' || typeof sid !== 'string' || typeof role !== 'string') {
      return { ok: false, reason: 'INVALID_TOKEN' };
    }
    return { ok: true, claims: { userId: sub, sessionId: sid, role: role as Role } };
  } catch (err) {
    return { ok: false, reason: err instanceof errors.JWTExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN' };
  }
}
