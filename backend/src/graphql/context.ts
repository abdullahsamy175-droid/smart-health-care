import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Logger } from 'pino';
import { db, type Db } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { enforce, type RateRuleName } from '../lib/rateLimit.js';
import { type AuthInfo, type RequestMeta, validateSession } from '../services/auth/sessions.js';
import { verifyAccessToken } from '../services/auth/tokens.js';
import { can, type Permission, requirePermission } from '../services/authz/permissions.js';
import { type ActorProfile, loadActorProfile } from '../services/authz/policy.js';
import type { Caller } from '../services/shared/caller.js';
import { type AuthFailureReason, unauthenticated } from './errors.js';

/** Per-request context available to every resolver. */
export interface GraphQLContext {
  requestId: string;
  db: Db;
  log: Logger;
  req: Request;
  res: Response;
  meta: RequestMeta;
  /** The signed-in user, or null. */
  auth: AuthInfo | null;
  /** Why `auth` is null when a token was sent (expired, idle, revoked...). */
  authFailure: AuthFailureReason | null;
  /** The signed-in user's place in the organisation model (doctor id, hospitals...), loaded once on first use. */
  actor(): Promise<ActorProfile>;
}

export async function resolveAuth(req: Request): Promise<{ auth: AuthInfo | null; authFailure: AuthFailureReason | null }> {
  const header = req.header('authorization');
  if (!header) return { auth: null, authFailure: null };
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) return { auth: null, authFailure: 'INVALID_TOKEN' };

  const verified = await verifyAccessToken(match[1]!);
  if (!verified.ok) return { auth: null, authFailure: verified.reason };

  const session = await validateSession(verified.claims);
  return session.ok ? { auth: session.auth, authFailure: null } : { auth: null, authFailure: session.reason };
}

export async function buildContext({ req, res }: { req: Request; res: Response }): Promise<GraphQLContext> {
  const incoming = req.header('x-request-id');
  const requestId = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();
  const { auth, authFailure } = await resolveAuth(req);
  let actorPromise: Promise<ActorProfile> | undefined;
  return {
    actor() {
      if (!auth) return Promise.reject(unauthenticated(authFailure ?? 'MISSING_TOKEN'));
      actorPromise ??= loadActorProfile(auth);
      return actorPromise;
    },
    requestId,
    db,
    log: logger.child({ requestId, userId: auth?.userId }),
    req,
    res,
    meta: { ip: req.ip ?? null, userAgent: req.header('user-agent') ?? null, requestId },
    auth,
    authFailure,
  };
}

/** Counts this call against a rate limit: per user when signed in, otherwise per IP address. */
export function rateLimit(ctx: GraphQLContext, rule: RateRuleName): void {
  enforce(rule, ctx.auth ? `user:${ctx.auth.userId}` : `ip:${ctx.meta.ip ?? 'unknown'}`);
}

/** Use at the top of any resolver that needs a signed-in user. */
export function requireAuth(ctx: GraphQLContext): AuthInfo {
  if (!ctx.auth) throw unauthenticated(ctx.authFailure ?? 'MISSING_TOKEN');
  return ctx.auth;
}

/** Signed in AND the role has the permission (Layer 1). Patient data also needs requirePatientAccess (Layer 2). */
export function requireRole(ctx: GraphQLContext, permission: Permission): AuthInfo {
  const auth = requireAuth(ctx);
  requirePermission(auth, permission);
  return auth;
}

/**
 * Signed in, role has the permission, and the actor profile loaded: what every service needs.
 * Pass several permissions to accept any one of them.
 */
export async function caller(ctx: GraphQLContext, ...anyOf: Permission[]): Promise<Caller> {
  const auth = requireAuth(ctx);
  if (anyOf.length > 0 && !anyOf.some((p) => can(auth.role, p))) requirePermission(auth, anyOf[0]!);
  return { actor: await ctx.actor(), meta: ctx.meta };
}
