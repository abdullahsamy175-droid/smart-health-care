/**
 * Who is calling a service, and the shared helpers every patient-data operation uses.
 * Resolvers build a Caller once (role checked, actor profile loaded) and pass it in.
 */
import type { DbOrTx } from '../../db/client.js';
import { type AuditEvent, recordAudit } from '../audit/index.js';
import type { RequestMeta } from '../auth/sessions.js';
import type { ActorProfile } from '../authz/policy.js';

export interface Caller {
  actor: ActorProfile;
  meta: RequestMeta;
}

/** Records an audit event with the caller's identity and request details filled in. */
export function audit(
  tx: DbOrTx,
  caller: Caller,
  event: Omit<AuditEvent, 'actorUserId' | 'actorRole' | 'ip' | 'userAgent' | 'requestId'>,
) {
  return recordAudit(tx, {
    ...event,
    actorUserId: caller.actor.userId,
    actorRole: caller.actor.role,
    ip: caller.meta.ip ?? null,
    userAgent: caller.meta.userAgent ?? null,
    requestId: caller.meta.requestId ?? null,
  });
}
