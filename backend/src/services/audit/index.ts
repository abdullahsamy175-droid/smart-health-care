import type { DbOrTx } from '../../db/client.js';
import { logger } from '../../lib/logger.js';

export type AuditActionName =
  | 'create'
  | 'read'
  | 'update'
  | 'delete'
  | 'login'
  | 'login_failed'
  | 'logout'
  | 'session_revoked'
  | 'consent_granted'
  | 'consent_revoked'
  | 'break_glass'
  | 'emergency_access'
  | 'dispense'
  | 'interaction_override'
  | 'export';

export interface AuditEvent {
  action: AuditActionName;
  entityType: string;
  entityId?: string | null;
  actorUserId?: string | null;
  actorRole?: 'patient' | 'doctor' | 'hospital_staff' | 'pharmacist' | 'admin' | null;
  patientId?: string | null;
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  /** Never put passwords, tokens, codes or National IDs here. */
  details?: Record<string, unknown> | null;
}

/**
 * Records an audit event inside the caller's transaction.
 *
 * TEMPORARY (Step 2.4): logs the event. Step 2.6 replaces the body with the hash-chained
 * insert into audit_logs; callers already pass their transaction so nothing else changes.
 */
export async function recordAudit(_tx: DbOrTx, event: AuditEvent): Promise<void> {
  logger.info({ audit: event }, `audit: ${event.action} ${event.entityType}`);
}
