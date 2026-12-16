import { boolean, date, index, pgTable, primaryKey, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, timestamps } from './_shared.js';
import { users } from './identity.js';

export const hospitals = pgTable(
  'hospitals',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    licenseNumber: text().notNull(),
    governorate: text().notNull(),
    city: text().notNull(),
    address: text(),
    phone: text(),
    email: text(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex('hospitals_license_number_uq').on(t.licenseNumber), index('hospitals_name_idx').on(t.name)],
);

export const departments = pgTable(
  'departments',
  {
    id: uuid().primaryKey().defaultRandom(),
    hospitalId: uuid()
      .notNull()
      .references(() => hospitals.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique('departments_hospital_name_uq').on(t.hospitalId, t.name)],
);

export const pharmacies = pgTable(
  'pharmacies',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    licenseNumber: text().notNull(),
    governorate: text().notNull(),
    city: text().notNull(),
    address: text(),
    phone: text(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex('pharmacies_license_number_uq').on(t.licenseNumber), index('pharmacies_name_idx').on(t.name)],
);

/** Doctor profile; one per doctor user account. */
export const doctors = pgTable(
  'doctors',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    specialty: text().notNull(),
    licenseNumber: text().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('doctors_user_uq').on(t.userId),
    uniqueIndex('doctors_license_number_uq').on(t.licenseNumber),
    index('doctors_specialty_idx').on(t.specialty),
  ],
);

/** Which hospitals a doctor practises at (replaces the embedded array of the document model). */
export const doctorHospitals = pgTable(
  'doctor_hospitals',
  {
    doctorId: uuid()
      .notNull()
      .references(() => doctors.id, { onDelete: 'cascade' }),
    hospitalId: uuid()
      .notNull()
      .references(() => hospitals.id, { onDelete: 'cascade' }),
    departmentId: uuid().references(() => departments.id, { onDelete: 'set null' }),
    since: date({ mode: 'string' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.doctorId, t.hospitalId] }), index('doctor_hospitals_hospital_idx').on(t.hospitalId)],
);

/** Hospital staff accounts (role hospital_staff); one hospital each. */
export const hospitalStaff = pgTable(
  'hospital_staff',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    hospitalId: uuid()
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    departmentId: uuid().references(() => departments.id, { onDelete: 'set null' }),
    jobTitle: text(),
    createdAt: createdAt(),
  },
  (t) => [index('hospital_staff_hospital_idx').on(t.hospitalId)],
);

/** Pharmacist accounts (role pharmacist); one pharmacy each. */
export const pharmacyStaff = pgTable(
  'pharmacy_staff',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    pharmacyId: uuid()
      .notNull()
      .references(() => pharmacies.id, { onDelete: 'restrict' }),
    licenseNumber: text(),
    createdAt: createdAt(),
  },
  (t) => [index('pharmacy_staff_pharmacy_idx').on(t.pharmacyId)],
);
