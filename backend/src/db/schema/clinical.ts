import { sql } from 'drizzle-orm';
import { bigint, check, index, numeric, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, serverNow, timestamps, tstz } from './_shared.js';
import { diagnosisStatus, encounterType, labReportStatus, labResultFlag, recordCategory } from './enums.js';
import { users } from './identity.js';
import { departments, doctors, hospitals } from './organizations.js';
import { patients } from './patients.js';

/** Uploaded files (lab PDFs, scans). Bytes live in the storage backend; this is the metadata. */
export const files = pgTable(
  'files',
  {
    id: uuid().primaryKey().defaultRandom(),
    storageKey: text().notNull(),
    originalName: text().notNull(),
    mimeType: text().notNull(),
    sizeBytes: bigint({ mode: 'number' }).notNull(),
    sha256: text().notNull(),
    /** Which part of the record the file belongs to; access follows that category. */
    category: recordCategory().notNull().default('documents'),
    patientId: uuid().references(() => patients.id, { onDelete: 'restrict' }),
    uploadedBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('files_storage_key_uq').on(t.storageKey),
    index('files_patient_idx').on(t.patientId),
    check('files_size_nonneg', sql`${t.sizeBytes} >= 0`),
    check('files_category_allowed', sql`${t.category} IN ('labs', 'documents')`),
  ],
);

/** A visit / encounter with visit notes (doctor visits and hospital-linked records, FR2.1–FR2.3). */
export const encounters = pgTable(
  'encounters',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    doctorId: uuid().references(() => doctors.id, { onDelete: 'restrict' }),
    hospitalId: uuid().references(() => hospitals.id, { onDelete: 'restrict' }),
    departmentId: uuid().references(() => departments.id, { onDelete: 'set null' }),
    type: encounterType().notNull(),
    occurredAt: tstz().notNull(),
    chiefComplaint: text(),
    notes: text(),
    /** The hospital's own record number, for linking internal systems (FR2.3). */
    externalRef: text(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    ...timestamps,
  },
  (t) => [
    index('encounters_patient_occurred_idx').on(t.patientId, t.occurredAt.desc()),
    index('encounters_doctor_idx').on(t.doctorId),
    index('encounters_hospital_idx').on(t.hospitalId),
  ],
);

export const diagnoses = pgTable(
  'diagnoses',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    encounterId: uuid().references(() => encounters.id, { onDelete: 'restrict' }),
    doctorId: uuid()
      .notNull()
      .references(() => doctors.id, { onDelete: 'restrict' }),
    icd10Code: text(),
    description: text().notNull(),
    status: diagnosisStatus().notNull().default('provisional'),
    diagnosedAt: tstz().notNull().defaultNow().$defaultFn(serverNow),
    notes: text(),
    ...timestamps,
  },
  (t) => [
    index('diagnoses_patient_diagnosed_idx').on(t.patientId, t.diagnosedAt.desc()),
    index('diagnoses_encounter_idx').on(t.encounterId),
    index('diagnoses_icd10_idx').on(t.icd10Code),
  ],
);

/** A lab order/report. Individual analyte values are rows in lab_results. */
export const labReports = pgTable(
  'lab_reports',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    encounterId: uuid().references(() => encounters.id, { onDelete: 'restrict' }),
    orderedByDoctorId: uuid().references(() => doctors.id, { onDelete: 'restrict' }),
    hospitalId: uuid().references(() => hospitals.id, { onDelete: 'restrict' }),
    testName: text().notNull(),
    status: labReportStatus().notNull().default('ordered'),
    orderedAt: tstz().notNull().defaultNow().$defaultFn(serverNow),
    resultedAt: tstz(),
    summary: text(),
    fileId: uuid().references(() => files.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [
    index('lab_reports_patient_ordered_idx').on(t.patientId, t.orderedAt.desc()),
    index('lab_reports_status_idx').on(t.status),
  ],
);

export const labResults = pgTable(
  'lab_results',
  {
    id: uuid().primaryKey().defaultRandom(),
    labReportId: uuid()
      .notNull()
      .references(() => labReports.id, { onDelete: 'cascade' }),
    analyte: text().notNull(),
    value: text().notNull(),
    numericValue: numeric({ precision: 14, scale: 4 }),
    unit: text(),
    referenceRange: text(),
    flag: labResultFlag(),
    createdAt: createdAt(),
  },
  (t) => [index('lab_results_report_idx').on(t.labReportId)],
);
