import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, timestamps, tstz } from './_shared.js';
import { appointmentStatus, checkStatus, notificationType } from './enums.js';
import { users } from './identity.js';
import { departments, doctors, hospitals } from './organizations.js';
import { patients } from './patients.js';

export const appointments = pgTable(
  'appointments',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    doctorId: uuid()
      .notNull()
      .references(() => doctors.id, { onDelete: 'restrict' }),
    hospitalId: uuid().references(() => hospitals.id, { onDelete: 'restrict' }),
    departmentId: uuid().references(() => departments.id, { onDelete: 'set null' }),
    scheduledStart: tstz().notNull(),
    scheduledEnd: tstz().notNull(),
    status: appointmentStatus().notNull().default('requested'),
    reason: text(),
    notes: text(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    ...timestamps,
  },
  (t) => [
    index('appointments_doctor_start_idx').on(t.doctorId, t.scheduledStart),
    index('appointments_patient_start_idx').on(t.patientId, t.scheduledStart),
    check('appointments_end_after_start', sql`${t.scheduledEnd} > ${t.scheduledStart}`),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: notificationType().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    /** Ids for deep links, e.g. { prescriptionId }. Never patient identifiers. */
    data: jsonb(),
    readAt: tstz(),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_user_created_idx').on(t.userId, t.createdAt.desc()),
    index('notifications_user_unread_idx').on(t.userId).where(sql`${t.readAt} IS NULL`),
  ],
);

/** AI symptom-checker runs (FR4.1). Results are advisory and labelled as computer-assisted. */
export const symptomChecks = pgTable(
  'symptom_checks',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    patientId: uuid().references(() => patients.id, { onDelete: 'restrict' }),
    /** De-identified inputs only: symptoms, age band, sex. */
    input: jsonb().notNull(),
    result: jsonb(),
    status: checkStatus().notNull(),
    modelVersion: text(),
    createdAt: createdAt(),
  },
  (t) => [index('symptom_checks_user_idx').on(t.userId), index('symptom_checks_patient_idx').on(t.patientId)],
);
