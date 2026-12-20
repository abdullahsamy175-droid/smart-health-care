import { sql } from 'drizzle-orm';
import { check, date, index, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, timestamps, tstz } from './_shared.js';
import { appointmentStatus, checkStatus, notificationType } from './enums.js';
import { users } from './identity.js';
import { departments, doctors, hospitals } from './organizations.js';
import { patients } from './patients.js';
import { prescriptionItems } from './prescriptions.js';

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
    /** The patient's reason for the visit. */
    reason: text(),
    notes: text(),
    /** The time the patient asked for, kept when the clinic confirms a different time. */
    requestedStart: tstz(),
    /** The clinic's message to the patient: a new time's explanation or why it was declined. */
    responseNote: text(),
    cancelledBy: uuid().references(() => users.id, { onDelete: 'restrict' }),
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

/**
 * In-app medicine reminders a patient sets for a prescribed medicine (Step 4.4). Times are
 * "HH:MM" in the patient's time zone; the scheduler sends one notification per time each day
 * from startsOn until endsOn (the end of the course), or until the patient stops them.
 */
export const medicationReminders = pgTable(
  'medication_reminders',
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: 'cascade' }),
    prescriptionItemId: uuid()
      .notNull()
      .references(() => prescriptionItems.id, { onDelete: 'cascade' }),
    times: text().array().notNull(),
    timeZone: text().notNull(),
    startsOn: date({ mode: 'string' }).notNull(),
    endsOn: date({ mode: 'string' }),
    stoppedAt: tstz(),
    /** The last reminder time sent; the scheduler only sends later ones. */
    lastSentFor: tstz(),
    ...timestamps,
  },
  (t) => [
    index('medication_reminders_patient_idx').on(t.patientId),
    uniqueIndex('medication_reminders_one_active_uq').on(t.prescriptionItemId).where(sql`${t.stoppedAt} IS NULL`),
    check('medication_reminders_times_count', sql`cardinality(${t.times}) BETWEEN 1 AND 6`),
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
