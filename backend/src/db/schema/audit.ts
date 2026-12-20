import { sql } from 'drizzle-orm';
import { bigint, check, index, inet, jsonb, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { serverNow, tstz } from './_shared.js';
import { auditAction, userRole } from './enums.js';

/**
 * Hash-chained, append-only audit log (FR5.2).
 *
 * hash = SHA-256(prevHash || canonical row contents), computed in Step 2.6.
 * A database trigger (custom migration) rejects UPDATE, DELETE and TRUNCATE.
 * No foreign keys on purpose: audit rows must outlive and never block changes to other
 * tables, and entityId can point at any table.
 */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    occurredAt: tstz().notNull().defaultNow().$defaultFn(serverNow),
    actorUserId: uuid(),
    actorRole: userRole(),
    action: auditAction().notNull(),
    entityType: text().notNull(),
    entityId: uuid(),
    /** Whose record was touched, so a patient can see who accessed their data. */
    patientId: uuid(),
    requestId: text(),
    ip: inet(),
    userAgent: text(),
    details: jsonb(),
    prevHash: text().notNull(),
    hash: text().notNull(),
  },
  (t) => [
    uniqueIndex('audit_logs_hash_uq').on(t.hash),
    index('audit_logs_patient_occurred_idx').on(t.patientId, t.occurredAt.desc()),
    index('audit_logs_actor_occurred_idx').on(t.actorUserId, t.occurredAt.desc()),
    index('audit_logs_entity_idx').on(t.entityType, t.entityId),
    check('audit_logs_hash_format', sql`${t.hash} ~ '^[0-9a-f]{64}$'`),
    check('audit_logs_prev_hash_format', sql`${t.prevHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * Single row holding the tip of the chain. Writers lock it (SELECT ... FOR UPDATE) inside
 * the transaction, so concurrent writes cannot fork the chain.
 */
export const auditChainHead = pgTable(
  'audit_chain_head',
  {
    id: smallint().primaryKey().default(1),
    lastAuditId: bigint({ mode: 'number' }),
    lastHash: text().notNull(),
    updatedAt: tstz().notNull().defaultNow().$defaultFn(serverNow),
  },
  (t) => [
    check('audit_chain_head_single_row', sql`${t.id} = 1`),
    check('audit_chain_head_hash_format', sql`${t.lastHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
