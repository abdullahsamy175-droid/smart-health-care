import { sql } from 'drizzle-orm';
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
 * Emergency QR cards (FR1.3, FR5.1). The QR holds a token derived from the card's id with
 * EMERGENCY_SECRET (so the patient can show the same QR again); only the token's hash is stored.
 * Scanning shows what the patient chose in `shows`. One active card per patient.
 */
export const emergencyAccessTokens = pgTable(
  'emergency_access_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull(),
    /** What a scan shows: name_age, blood_type, allergies, conditions, emergency_contact. */
    shows: text().array().notNull().default(sql`'{name_age,blood_type,allergies,conditions,emergency_contact}'::text[]`),
    createdAt: createdAt(),
    lastUsedAt: tstz(),
    revokedAt: tstz(),
  },
  (t) => [
    uniqueIndex('emergency_access_tokens_token_hash_uq').on(t.tokenHash),
    index('emergency_access_tokens_patient_idx').on(t.patientId),
    uniqueIndex('emergency_access_tokens_one_active_uq').on(t.patientId).where(sql`${t.revokedAt} IS NULL`),
  ],
);
