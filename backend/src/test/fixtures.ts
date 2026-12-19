/**
 * A small synthetic world for API tests: two hospitals, a pharmacy, one user per role and two
 * patients. Everyone signs in through the real login mutation. All data is made up; National IDs
 * are generated to pass format validation only.
 */
import { db } from '../db/client.js';
import {
  doctorHospitals,
  doctors,
  hospitals,
  hospitalStaff,
  medications,
  patients,
  pharmacies,
  pharmacyStaff,
  users,
} from '../db/schema/index.js';
import { hashPassword } from '../services/auth/password.js';
import type { Role } from '../services/auth/tokens.js';
import { nationalIdCrypto } from '../services/crypto/index.js';
import type { TestServer } from './helpers.js';

export const PASSWORD = 'synthetic-pass-123';

/** A valid-format synthetic National ID: born 1 Jan 1990 in Cairo, sequence n. */
export const syntheticNid = (n: number, gender: 'male' | 'female' = 'male') =>
  `2900101` + `01` + String(n).padStart(3, '0') + (gender === 'male' ? '1' : '2') + '0';

let passwordHash: string | undefined;
let seq = 0;

async function user(role: Role, name: string) {
  passwordHash ??= await hashPassword(PASSWORD);
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}.${++seq}@example.test`;
  const [u] = await db
    .insert(users)
    .values({ email, passwordHash, fullName: name, role, status: 'active', emailVerifiedAt: new Date() })
    .returning({ id: users.id });
  return { userId: u!.id, email };
}

async function signIn(api: TestServer, email: string): Promise<string> {
  const r = await api.gql(`mutation($e: String!, $p: String!) { login(email: $e, password: $p) { accessToken } }`, {
    e: email,
    p: PASSWORD,
  });
  if (!r.data) throw new Error(`login failed for ${email}: ${JSON.stringify(r.errors)}`);
  return r.data.login.accessToken as string;
}

export interface Actor {
  userId: string;
  email: string;
  token: string;
}

export async function buildWorld(api: TestServer) {
  const [h1] = await db.insert(hospitals).values({ name: 'Nile General', licenseNumber: 'H-001', governorate: 'Cairo', city: 'Cairo' }).returning();
  const [h2] = await db.insert(hospitals).values({ name: 'Delta Clinic', licenseNumber: 'H-002', governorate: 'Giza', city: 'Giza' }).returning();
  const [ph] = await db.insert(pharmacies).values({ name: 'Lotus Pharmacy', licenseNumber: 'P-001', governorate: 'Cairo', city: 'Cairo' }).returning();
  const [amox] = await db.insert(medications).values({ genericName: 'Amoxicillin', form: 'capsule', strength: '500 mg' }).returning();
  const [para] = await db.insert(medications).values({ genericName: 'Paracetamol', brandName: 'Panadol', form: 'tablet', strength: '500 mg' }).returning();
  const [ibu] = await db.insert(medications).values({ genericName: 'Ibuprofen', form: 'tablet', strength: '400 mg' }).returning();

  const admin = await user('admin', 'Admin User');
  const docA = await user('doctor', 'Dr Amal Hassan'); // works at Nile General
  const docB = await user('doctor', 'Dr Karim Fathy'); // private clinic, no hospital
  const staff = await user('hospital_staff', 'Mona Records'); // Nile General
  const pharm = await user('pharmacist', 'Omar Pharmacist'); // Lotus Pharmacy
  const p1User = await user('patient', 'Sara Ali');
  const p2User = await user('patient', 'Youssef Adel');

  const [dA] = await db.insert(doctors).values({ userId: docA.userId, specialty: 'Internal Medicine', licenseNumber: 'D-001' }).returning();
  const [dB] = await db.insert(doctors).values({ userId: docB.userId, specialty: 'Cardiology', licenseNumber: 'D-002' }).returning();
  await db.insert(doctorHospitals).values({ doctorId: dA!.id, hospitalId: h1!.id });
  await db.insert(hospitalStaff).values({ userId: staff.userId, hospitalId: h1!.id, jobTitle: 'Records' });
  await db.insert(pharmacyStaff).values({ userId: pharm.userId, pharmacyId: ph!.id });

  const patient = async (userId: string, n: number, first: string, last: string, gender: 'male' | 'female') => {
    const [p] = await db
      .insert(patients)
      .values({
        ...nationalIdCrypto.protect(syntheticNid(n, gender)),
        userId,
        firstName: first,
        lastName: last,
        dateOfBirth: '1990-01-01',
        gender,
        aggregationConsentAt: new Date(),
      })
      .returning();
    return p!.id;
  };
  const p1 = await patient(p1User.userId, 1, 'Sara', 'Ali', 'female');
  const p2 = await patient(p2User.userId, 2, 'Youssef', 'Adel', 'male');

  const withToken = async (a: { userId: string; email: string }): Promise<Actor> => ({ ...a, token: await signIn(api, a.email) });
  return {
    hospitalId: h1!.id,
    otherHospitalId: h2!.id,
    pharmacyId: ph!.id,
    meds: { amoxicillin: amox!.id, paracetamol: para!.id, ibuprofen: ibu!.id },
    doctorAId: dA!.id,
    doctorBId: dB!.id,
    p1,
    p2,
    admin: await withToken(admin),
    docA: await withToken(docA),
    docB: await withToken(docB),
    staff: await withToken(staff),
    pharm: await withToken(pharm),
    patient1: await withToken(p1User),
    patient2: await withToken(p2User),
  };
}

export type World = Awaited<ReturnType<typeof buildWorld>>;
