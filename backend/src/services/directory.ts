/** Read-only directory of organisations, doctors and medicines, for any signed-in user. */
import { and, asc, eq, ilike, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { departments, doctorHospitals, doctors, hospitals, medications, pharmacies, users } from '../db/schema/index.js';
import { paging, parseInput, uuid } from './shared/validation.js';

const Filter = paging.extend({ search: z.string().trim().max(100).nullish() });
const like = (s: string | null | undefined) => (s ? `%${s.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null);

export function listHospitals(raw: unknown) {
  const f = parseInput(Filter, raw ?? {});
  const l = like(f.search);
  return db
    .select()
    .from(hospitals)
    .where(and(eq(hospitals.isActive, true), l ? or(ilike(hospitals.name, l), ilike(hospitals.city, l)) : undefined))
    .orderBy(asc(hospitals.name))
    .limit(f.limit)
    .offset(f.offset);
}

export function listPharmacies(raw: unknown) {
  const f = parseInput(Filter, raw ?? {});
  const l = like(f.search);
  return db
    .select()
    .from(pharmacies)
    .where(and(eq(pharmacies.isActive, true), l ? or(ilike(pharmacies.name, l), ilike(pharmacies.city, l)) : undefined))
    .orderBy(asc(pharmacies.name))
    .limit(f.limit)
    .offset(f.offset);
}

export function departmentsOf(hospitalId: string) {
  return db.select().from(departments).where(eq(departments.hospitalId, hospitalId)).orderBy(asc(departments.name));
}

export async function listDoctors(raw: unknown) {
  const f = parseInput(Filter.extend({ specialty: z.string().trim().max(100).nullish(), hospitalId: uuid('hospital id').nullish() }), raw ?? {});
  const l = like(f.search);
  const atHospital = f.hospitalId
    ? db.select({ id: doctorHospitals.doctorId }).from(doctorHospitals).where(eq(doctorHospitals.hospitalId, f.hospitalId))
    : null;
  return db
    .select({ id: doctors.id, userId: doctors.userId, fullName: users.fullName, specialty: doctors.specialty })
    .from(doctors)
    .innerJoin(users, eq(users.id, doctors.userId))
    .where(
      and(
        eq(users.status, 'active'),
        l ? ilike(users.fullName, l) : undefined,
        f.specialty ? ilike(doctors.specialty, like(f.specialty)!) : undefined,
        atHospital ? inArray(doctors.id, atHospital) : undefined,
      ),
    )
    .orderBy(asc(users.fullName))
    .limit(f.limit)
    .offset(f.offset);
}

export async function hospitalsOfDoctor(doctorId: string) {
  return db
    .select({ hospital: hospitals })
    .from(doctorHospitals)
    .innerJoin(hospitals, eq(hospitals.id, doctorHospitals.hospitalId))
    .where(eq(doctorHospitals.doctorId, doctorId))
    .then((rows) => rows.map((r) => r.hospital));
}

export function listMedications(raw: unknown) {
  const f = parseInput(Filter, raw ?? {});
  const l = like(f.search);
  return db
    .select()
    .from(medications)
    .where(and(eq(medications.isActive, true), l ? or(ilike(medications.genericName, l), ilike(medications.brandName, l)) : undefined))
    .orderBy(asc(medications.genericName))
    .limit(f.limit)
    .offset(f.offset);
}

/** Hospitals by id, by name (for "the hospitals you work at"). */
export function hospitalsByIds(ids: string[]) {
  if (ids.length === 0) return Promise.resolve([]);
  return db.select().from(hospitals).where(inArray(hospitals.id, ids)).orderBy(asc(hospitals.name));
}
