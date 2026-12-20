import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, serverNow, tstz } from './_shared.js';
import { consentGranteeType, consentStatus, recordCategory } from './enums.js';
import { users } from './identity.js';
import { doctors, hospitals, pharmacies } from './organizations.js';
import { patients } from './patients.js';

/**
 * Patient consent: which doctor, hospital or pharmacy may see which parts of the record,
 * until when. Exactly one grantee column is set, matching `granteeType`.
 */
export const consents = pgTable(
  'consents',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    granteeType: consentGranteeType().notNull(),
    granteeDoctorId: uuid().references(() => doctors.id, { onDelete: 'cascade' }),
    granteeHospitalId: uuid().references(() => hospitals.id, { onDelete: 'cascade' }),
    granteePharmacyId: uuid().references(() => pharmacies.id, { onDelete: 'cascade' }),
    scopes: recordCategory().array().notNull(),
    status: consentStatus().notNull().default('active'),
    grantedAt: tstz().notNull().defaultNow().$defaultFn(serverNow),
    expiresAt: tstz(),
    revokedAt: tstz(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    index('consents_patient_idx').on(t.patientId),
    index('consents_grantee_doctor_idx').on(t.granteeDoctorId),
    index('consents_grantee_hospital_idx').on(t.granteeHospitalId),
    index('consents_grantee_pharmacy_idx').on(t.granteePharmacyId),
    check(
      'consents_grantee_matches_type',
      sql`(${t.granteeType} = 'doctor'   AND ${t.granteeDoctorId}   IS NOT NULL AND ${t.granteeHospitalId} IS NULL     AND ${t.granteePharmacyId} IS NULL)
       OR (${t.granteeType} = 'hospital' AND ${t.granteeHospitalId} IS NOT NULL AND ${t.granteeDoctorId}   IS NULL     AND ${t.granteePharmacyId} IS NULL)
       OR (${t.granteeType} = 'pharmacy' AND ${t.granteePharmacyId} IS NOT NULL AND ${t.granteeDoctorId}   IS NULL     AND ${t.granteeHospitalId} IS NULL)`,
    ),
    check('consents_scopes_not_empty', sql`cardinality(${t.scopes}) > 0`),
    check('consents_expiry_after_grant', sql`${t.expiresAt} IS NULL OR ${t.expiresAt} > ${t.grantedAt}`),
  ],
);

/**
 * Break-glass: emergency access without consent. A reason is mandatory, access is
 * time-limited, and every use is audited and later reviewed by an admin.
 */
export const breakGlassAccesses = pgTable(
  'break_glass_accesses',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    reason: text().notNull(),
    startedAt: createdAt(),
    expiresAt: tstz().notNull(),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'restrict' }),
    reviewedAt: tstz(),
    reviewOutcome: text(),
  },
  (t) => [
    index('break_glass_patient_idx').on(t.patientId),
    index('break_glass_user_idx').on(t.userId),
    index('break_glass_unreviewed_idx').on(t.startedAt).where(sql`${t.reviewedAt} IS NULL`),
    check('break_glass_reason_not_blank', sql`length(trim(${t.reason})) >= 10`),
    check('break_glass_expiry_after_start', sql`${t.expiresAt} > ${t.startedAt}`),
  ],
);
