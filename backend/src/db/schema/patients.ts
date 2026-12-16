import { boolean, date, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, timestamps, tstz } from './_shared.js';
import { allergySeverity, bloodType, gender } from './enums.js';
import { users } from './identity.js';

/**
 * Patient master record, keyed by National ID.
 * - `nationalIdEncrypted`: AES-256-GCM ciphertext (Step 2.3); the plain ID is never stored.
 * - `nationalIdHash`: HMAC-SHA256 blind index, used for exact-match lookup and uniqueness.
 * - `userId` is nullable: a hospital can register a patient before they create an account.
 */
export const patients = pgTable(
  'patients',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    nationalIdEncrypted: text().notNull(),
    nationalIdHash: text().notNull(),
    firstName: text().notNull(),
    lastName: text().notNull(),
    dateOfBirth: date({ mode: 'string' }).notNull(),
    gender: gender().notNull(),
    bloodType: bloodType().notNull().default('unknown'),
    phone: text(),
    governorate: text(),
    address: text(),
    emergencyContactName: text(),
    emergencyContactPhone: text(),
    emergencyContactRelation: text(),
    /** When the patient gave the onboarding consent to aggregate records across entities. */
    aggregationConsentAt: tstz(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('patients_national_id_hash_uq').on(t.nationalIdHash),
    uniqueIndex('patients_user_uq').on(t.userId),
    index('patients_last_name_idx').on(t.lastName),
  ],
);

/** Medicines (catalogue). Prescription items and drug allergies point here. */
export const medications = pgTable(
  'medications',
  {
    id: uuid().primaryKey().defaultRandom(),
    genericName: text().notNull(),
    brandName: text(),
    form: text().notNull(), // tablet, syrup, injection...
    strength: text(), // "500 mg", "5 mg/ml"
    atcCode: text(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index('medications_generic_name_idx').on(t.genericName),
    index('medications_brand_name_idx').on(t.brandName),
    index('medications_atc_code_idx').on(t.atcCode),
  ],
);

export const patientAllergies = pgTable(
  'patient_allergies',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    allergen: text().notNull(),
    /** Set for drug allergies so interaction checks can match the catalogue. */
    medicationId: uuid().references(() => medications.id, { onDelete: 'set null' }),
    reaction: text(),
    severity: allergySeverity().notNull(),
    isActive: boolean().notNull().default(true),
    recordedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('patient_allergies_patient_idx').on(t.patientId)],
);

export const patientChronicConditions = pgTable(
  'patient_chronic_conditions',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    conditionName: text().notNull(),
    icd10Code: text(),
    diagnosedOn: date({ mode: 'string' }),
    notes: text(),
    isActive: boolean().notNull().default(true),
    recordedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('patient_chronic_conditions_patient_idx').on(t.patientId)],
);

/**
 * Emergency QR card tokens. The QR encodes a random token; only its hash is stored.
 * Scanning shows blood type, allergies, chronic conditions and emergency contact (FR5.1).
 */
export const emergencyAccessTokens = pgTable(
  'emergency_access_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull(),
    createdAt: createdAt(),
    lastUsedAt: tstz(),
    revokedAt: tstz(),
  },
  (t) => [
    uniqueIndex('emergency_access_tokens_token_hash_uq').on(t.tokenHash),
    index('emergency_access_tokens_patient_idx').on(t.patientId),
  ],
);
