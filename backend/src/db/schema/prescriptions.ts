import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, serverNow, timestamps, tstz } from './_shared.js';
import { checkStatus, interactionSeverity, prescriptionStatus } from './enums.js';
import { users } from './identity.js';
import { doctors, pharmacies } from './organizations.js';
import { encounters } from './clinical.js';
import { medications, patients } from './patients.js';

/**
 * E-prescription (FR3). `publicCode` is the short code a pharmacist types or scans;
 * `signature` is the server signature over the prescription contents (authenticity check).
 */
export const prescriptions = pgTable(
  'prescriptions',
  {
    id: uuid().primaryKey().defaultRandom(),
    publicCode: text().notNull(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    doctorId: uuid()
      .notNull()
      .references(() => doctors.id, { onDelete: 'restrict' }),
    encounterId: uuid().references(() => encounters.id, { onDelete: 'restrict' }),
    status: prescriptionStatus().notNull().default('issued'),
    issuedAt: tstz().notNull().defaultNow().$defaultFn(serverNow),
    expiresAt: tstz().notNull(),
    notes: text(),
    signature: text().notNull(),
    cancelledAt: tstz(),
    cancelReason: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('prescriptions_public_code_uq').on(t.publicCode),
    index('prescriptions_patient_issued_idx').on(t.patientId, t.issuedAt.desc()),
    index('prescriptions_doctor_idx').on(t.doctorId),
    index('prescriptions_status_idx').on(t.status),
    check('prescriptions_expiry_after_issue', sql`${t.expiresAt} > ${t.issuedAt}`),
  ],
);

export const prescriptionItems = pgTable(
  'prescription_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    prescriptionId: uuid()
      .notNull()
      .references(() => prescriptions.id, { onDelete: 'cascade' }),
    medicationId: uuid()
      .notNull()
      .references(() => medications.id, { onDelete: 'restrict' }),
    dosage: text().notNull(), // "1 tablet"
    frequency: text().notNull(), // "every 8 hours"
    route: text(), // oral, IV...
    durationDays: integer(),
    quantity: integer().notNull(),
    dispensedQuantity: integer().notNull().default(0),
    instructions: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index('prescription_items_prescription_idx').on(t.prescriptionId),
    index('prescription_items_medication_idx').on(t.medicationId),
    check('prescription_items_quantity_positive', sql`${t.quantity} > 0`),
    check(
      'prescription_items_dispensed_in_range',
      sql`${t.dispensedQuantity} >= 0 AND ${t.dispensedQuantity} <= ${t.quantity}`,
    ),
    check('prescription_items_duration_positive', sql`${t.durationDays} IS NULL OR ${t.durationDays} > 0`),
  ],
);

/** Each dispensing event at a pharmacy (supports partial dispensing). */
export const prescriptionDispensations = pgTable(
  'prescription_dispensations',
  {
    id: uuid().primaryKey().defaultRandom(),
    prescriptionId: uuid()
      .notNull()
      .references(() => prescriptions.id, { onDelete: 'restrict' }),
    pharmacyId: uuid()
      .notNull()
      .references(() => pharmacies.id, { onDelete: 'restrict' }),
    dispensedBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    dispensedAt: tstz().notNull().defaultNow().$defaultFn(serverNow),
    /** [{ prescriptionItemId, quantity }] */
    items: jsonb().notNull(),
    notes: text(),
  },
  (t) => [
    index('prescription_dispensations_prescription_idx').on(t.prescriptionId),
    index('prescription_dispensations_pharmacy_idx').on(t.pharmacyId),
  ],
);

/**
 * Safety check run when a prescription is written (FR3.3): drug allergies, duplicates and
 * medicines already being taken. Saved in the same transaction as the prescription.
 * `engine` is always `rules` (the checks are deterministic).
 */
export const interactionChecks = pgTable(
  'interaction_checks',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    prescriptionId: uuid().references(() => prescriptions.id, { onDelete: 'restrict' }),
    requestedBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: checkStatus().notNull(),
    highestSeverity: interactionSeverity().notNull().default('none'),
    engine: text().notNull(), // 'rules'
    /** [{ type, severity, drugs, message, source }] */
    findings: jsonb().notNull().default(sql`'[]'::jsonb`),
    /** A doctor who proceeds despite a warning must give a reason. */
    overrideReason: text(),
    overriddenAt: tstz(),
    createdAt: createdAt(),
  },
  (t) => [
    index('interaction_checks_patient_idx').on(t.patientId),
    index('interaction_checks_prescription_idx').on(t.prescriptionId),
  ],
);
