import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, db } from '../../db/client.js';
import {
  breakGlassAccesses,
  consents,
  doctorHospitals,
  doctors,
  hospitals,
  hospitalStaff,
  patients,
  pharmacies,
  pharmacyStaff,
  users,
} from '../../db/schema/index.js';
import { resetDatabase } from '../../test/helpers.js';
import type { Role } from '../auth/tokens.js';
import { nationalIdCrypto } from '../crypto/index.js';
import {
  type ActorProfile,
  decidePatientAccess,
  loadActorProfile,
  type RecordCategory,
  readableCategories,
  requirePatientAccess,
} from './policy.js';

// ── Fixture: one hospital, one pharmacy, two doctors (one works at the hospital), staff, two patients ──
interface World {
  hospitalId: string;
  otherHospitalId: string;
  pharmacyId: string;
  p1: string; // patient ids
  p2: string;
  actors: Record<'patient1' | 'patient2' | 'docAtHospital' | 'docElsewhere' | 'staff' | 'pharmacist' | 'admin', ActorProfile>;
}

let n = 0;
async function user(role: Role, name: string) {
  const [u] = await db
    .insert(users)
    .values({ email: `${name}-${++n}@example.test`, passwordHash: 'x', fullName: name, role, status: 'active' })
    .returning({ id: users.id });
  return u!.id;
}

async function patient(nid: string, userId: string | null) {
  const [p] = await db
    .insert(patients)
    .values({ ...nationalIdCrypto.protect(nid), userId, firstName: 'P', lastName: nid.slice(-4), dateOfBirth: '1990-01-01', gender: 'male' })
    .returning({ id: patients.id });
  return p!.id;
}

async function buildWorld(): Promise<World> {
  const [h] = await db.insert(hospitals).values({ name: 'Central', licenseNumber: 'H-1', governorate: 'Cairo', city: 'Cairo' }).returning();
  const [h2] = await db.insert(hospitals).values({ name: 'North', licenseNumber: 'H-2', governorate: 'Giza', city: 'Giza' }).returning();
  const [ph] = await db.insert(pharmacies).values({ name: 'Nile Pharmacy', licenseNumber: 'PH-1', governorate: 'Cairo', city: 'Cairo' }).returning();

  const patient1User = await user('patient', 'patient1');
  const patient2User = await user('patient', 'patient2');
  const p1 = await patient('29001010123456', patient1User);
  const p2 = await patient('30506152112349', patient2User);

  const docAtHospitalUser = await user('doctor', 'docA');
  const docElsewhereUser = await user('doctor', 'docB');
  const [dA] = await db.insert(doctors).values({ userId: docAtHospitalUser, specialty: 'Cardiology', licenseNumber: 'D-1' }).returning();
  await db.insert(doctors).values({ userId: docElsewhereUser, specialty: 'Dermatology', licenseNumber: 'D-2' });
  await db.insert(doctorHospitals).values({ doctorId: dA!.id, hospitalId: h!.id });

  const staffUser = await user('hospital_staff', 'staff');
  await db.insert(hospitalStaff).values({ userId: staffUser, hospitalId: h!.id, jobTitle: 'Records clerk' });
  const pharmacistUser = await user('pharmacist', 'pharmacist');
  await db.insert(pharmacyStaff).values({ userId: pharmacistUser, pharmacyId: ph!.id });
  const adminUser = await user('admin', 'admin');

  const profile = (userId: string, role: Role) => loadActorProfile({ userId, role });
  return {
    hospitalId: h!.id,
    otherHospitalId: h2!.id,
    pharmacyId: ph!.id,
    p1,
    p2,
    actors: {
      patient1: await profile(patient1User, 'patient'),
      patient2: await profile(patient2User, 'patient'),
      docAtHospital: await profile(docAtHospitalUser, 'doctor'),
      docElsewhere: await profile(docElsewhereUser, 'doctor'),
      staff: await profile(staffUser, 'hospital_staff'),
      pharmacist: await profile(pharmacistUser, 'pharmacist'),
      admin: await profile(adminUser, 'admin'),
    },
  };
}

type Grantee = { doctorId: string } | { hospitalId: string } | { pharmacyId: string };
async function grant(w: World, patientId: string, to: Grantee, scopes: RecordCategory[], extra: Partial<typeof consents.$inferInsert> = {}) {
  const granteeType = 'doctorId' in to ? 'doctor' : 'hospitalId' in to ? 'hospital' : 'pharmacy';
  const [c] = await db
    .insert(consents)
    .values({
      patientId,
      granteeType,
      granteeDoctorId: 'doctorId' in to ? to.doctorId : null,
      granteeHospitalId: 'hospitalId' in to ? to.hospitalId : null,
      granteePharmacyId: 'pharmacyId' in to ? to.pharmacyId : null,
      scopes,
      createdBy: w.actors.patient1.userId,
      ...extra,
    })
    .returning();
  return c!;
}

const allowed = async (actor: ActorProfile, patientId: string, category: RecordCategory, mode: 'read' | 'write' = 'read') =>
  decidePatientAccess(actor, patientId, category, mode);

let w: World;
beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
});
afterAll(async () => {
  await closeDatabase();
});

// ── Actor profiles ────────────────────────────────────────────────────────
describe('loadActorProfile', () => {
  it('finds each user’s patient record, doctor id, hospitals and pharmacy', () => {
    expect(w.actors.patient1.patientId).toBe(w.p1);
    expect(w.actors.docAtHospital.doctorId).toBeTruthy();
    expect(w.actors.docAtHospital.hospitalIds).toEqual([w.hospitalId]);
    expect(w.actors.docElsewhere.hospitalIds).toEqual([]);
    expect(w.actors.staff.hospitalIds).toEqual([w.hospitalId]);
    expect(w.actors.pharmacist.pharmacyId).toBe(w.pharmacyId);
    expect(w.actors.admin).toMatchObject({ patientId: null, doctorId: null, hospitalIds: [], pharmacyId: null });
  });
});

// ── Own record ────────────────────────────────────────────────────────────
describe('patients', () => {
  it('see their whole record and nobody else’s', async () => {
    expect(await readableCategories(w.actors.patient1, w.p1)).toHaveLength(8);
    expect(await readableCategories(w.actors.patient1, w.p2)).toEqual([]);
    expect(await allowed(w.actors.patient1, w.p2, 'demographics')).toEqual({ allowed: false, reason: 'NOT_OWN_RECORD' });
  });
});

// ── Consent ───────────────────────────────────────────────────────────────
describe('consent', () => {
  it('without consent a doctor sees nothing', async () => {
    expect(await allowed(w.actors.docAtHospital, w.p1, 'diagnoses')).toEqual({ allowed: false, reason: 'NO_CONSENT' });
    expect(await readableCategories(w.actors.docAtHospital, w.p1)).toEqual([]);
  });

  it('consent to a doctor opens only the named categories, only for that doctor and patient', async () => {
    await grant(w, w.p1, { doctorId: w.actors.docElsewhere.doctorId! }, ['diagnoses', 'prescriptions']);
    expect(await allowed(w.actors.docElsewhere, w.p1, 'diagnoses')).toEqual({ allowed: true, basis: 'consent' });
    expect(await readableCategories(w.actors.docElsewhere, w.p1)).toEqual(['diagnoses', 'prescriptions']);
    expect((await allowed(w.actors.docElsewhere, w.p1, 'labs')).allowed).toBe(false);
    expect((await allowed(w.actors.docAtHospital, w.p1, 'diagnoses')).allowed).toBe(false); // other doctor
    expect((await allowed(w.actors.docElsewhere, w.p2, 'diagnoses')).allowed).toBe(false); // other patient
  });

  it('consent to a hospital covers its doctors and staff, within each role’s cap', async () => {
    await grant(w, w.p1, { hospitalId: w.hospitalId }, ['encounters', 'labs', 'diagnoses']);
    expect((await allowed(w.actors.docAtHospital, w.p1, 'diagnoses')).allowed).toBe(true);
    expect((await allowed(w.actors.docElsewhere, w.p1, 'diagnoses')).allowed).toBe(false); // not at that hospital
    expect((await allowed(w.actors.staff, w.p1, 'labs')).allowed).toBe(true);
    expect(await allowed(w.actors.staff, w.p1, 'diagnoses')).toEqual({ allowed: false, reason: 'ROLE_NOT_PERMITTED' });
    expect(await readableCategories(w.actors.staff, w.p1)).toEqual(['encounters', 'labs']);
  });

  it('consent to another hospital does not help', async () => {
    await grant(w, w.p1, { hospitalId: w.otherHospitalId }, ['encounters']);
    expect((await allowed(w.actors.staff, w.p1, 'encounters')).allowed).toBe(false);
  });

  it('a pharmacy with consent sees prescriptions but never diagnoses', async () => {
    await grant(w, w.p1, { pharmacyId: w.pharmacyId }, ['prescriptions', 'diagnoses', 'labs']);
    expect((await allowed(w.actors.pharmacist, w.p1, 'prescriptions')).allowed).toBe(true);
    expect(await allowed(w.actors.pharmacist, w.p1, 'diagnoses')).toEqual({ allowed: false, reason: 'ROLE_NOT_PERMITTED' });
    expect(await readableCategories(w.actors.pharmacist, w.p1)).toEqual(['prescriptions']);
  });

  it('ignores expired, revoked and not-yet-started consents', async () => {
    const doc = { doctorId: w.actors.docElsewhere.doctorId! };
    await grant(w, w.p1, doc, ['diagnoses'], { grantedAt: sql`now() - interval '2 days'` as never, expiresAt: sql`now() - interval '1 day'` as never });
    await grant(w, w.p1, doc, ['labs'], { status: 'revoked', revokedAt: new Date() });
    await grant(w, w.p1, doc, ['encounters'], { revokedAt: new Date() }); // revoked_at set even though status says active
    await grant(w, w.p1, doc, ['prescriptions'], { grantedAt: sql`now() + interval '1 day'` as never });
    expect(await readableCategories(w.actors.docElsewhere, w.p1)).toEqual([]);
  });

  it('a consent created just before a backwards clock step still counts', async () => {
    const doc = w.actors.docElsewhere;
    // As if the database clock was stepped back 2 s right after the consent was stamped.
    await grant(w, w.p1, { doctorId: doc.doctorId! }, ['diagnoses'], { grantedAt: sql`now() + interval '2 seconds'` as never });
    expect((await decidePatientAccess(doc, w.p1, 'diagnoses', 'read')).allowed).toBe(true);
    // Evaluated at a fixed earlier moment, it had not started yet.
    expect((await decidePatientAccess(doc, w.p1, 'diagnoses', 'read', new Date(Date.now() - 60_000))).allowed).toBe(false);
  });

  it('revoking takes effect immediately', async () => {
    const c = await grant(w, w.p1, { doctorId: w.actors.docElsewhere.doctorId! }, ['diagnoses']);
    expect((await allowed(w.actors.docElsewhere, w.p1, 'diagnoses')).allowed).toBe(true);
    await db.update(consents).set({ status: 'revoked', revokedAt: new Date() }).where(eq(consents.id, c.id));
    expect((await allowed(w.actors.docElsewhere, w.p1, 'diagnoses')).allowed).toBe(false);
  });

  it('write access follows consent and the write cap', async () => {
    await grant(w, w.p1, { hospitalId: w.hospitalId }, ['diagnoses', 'encounters', 'demographics']);
    expect((await allowed(w.actors.docAtHospital, w.p1, 'diagnoses', 'write')).allowed).toBe(true);
    expect((await allowed(w.actors.docAtHospital, w.p1, 'demographics', 'write')).allowed).toBe(false); // not in doctor write cap
    expect((await allowed(w.actors.staff, w.p1, 'encounters', 'write')).allowed).toBe(true);
    expect((await allowed(w.actors.staff, w.p1, 'diagnoses', 'write')).allowed).toBe(false);
    expect((await allowed(w.actors.patient1, w.p1, 'diagnoses', 'write')).allowed).toBe(false);
    expect((await allowed(w.actors.patient1, w.p1, 'demographics', 'write')).allowed).toBe(true);
  });
});

// ── Break-glass ───────────────────────────────────────────────────────────
describe('break-glass', () => {
  const open = (userId: string, patientId: string, expires = sql`now() + interval '1 hour'`) =>
    db.insert(breakGlassAccesses).values({
      patientId,
      userId,
      reason: 'Unconscious patient in the emergency room',
      expiresAt: expires as never,
    });

  it('gives the doctor who opened it full access to that patient until it expires', async () => {
    await open(w.actors.docElsewhere.userId, w.p1);
    expect(await allowed(w.actors.docElsewhere, w.p1, 'diagnoses')).toEqual({ allowed: true, basis: 'break_glass' });
    expect(await readableCategories(w.actors.docElsewhere, w.p1)).toHaveLength(8);
    expect((await allowed(w.actors.docElsewhere, w.p1, 'prescriptions', 'write')).allowed).toBe(true);
    expect((await allowed(w.actors.docElsewhere, w.p2, 'diagnoses')).allowed).toBe(false); // other patient
    expect((await allowed(w.actors.docAtHospital, w.p1, 'diagnoses')).allowed).toBe(false); // other doctor
  });

  it('stops when it expires', async () => {
    await open(w.actors.docElsewhere.userId, w.p1, sql`now() + interval '1 second'`);
    await db.update(breakGlassAccesses).set({ startedAt: sql`now() - interval '2 hours'` as never, expiresAt: sql`now() - interval '1 hour'` as never });
    expect((await allowed(w.actors.docElsewhere, w.p1, 'diagnoses')).allowed).toBe(false);
  });

  it('does nothing for non-doctors even if a row exists', async () => {
    await open(w.actors.staff.userId, w.p1);
    await open(w.actors.pharmacist.userId, w.p1);
    expect(await readableCategories(w.actors.staff, w.p1)).toEqual([]);
    expect(await readableCategories(w.actors.pharmacist, w.p1)).toEqual([]);
  });
});

// ── Admin and the throwing guard ──────────────────────────────────────────
describe('admin and requirePatientAccess', () => {
  it('admins get nothing, even with consents and break-glass rows in place', async () => {
    await grant(w, w.p1, { hospitalId: w.hospitalId }, ['demographics', 'diagnoses']);
    await db.insert(breakGlassAccesses).values({ patientId: w.p1, userId: w.actors.admin.userId, reason: 'Trying to read records', expiresAt: sql`now() + interval '1 hour'` as never });
    expect(await readableCategories(w.actors.admin, w.p1)).toEqual([]);
  });

  it('requirePatientAccess returns the basis or throws FORBIDDEN with the reason', async () => {
    await grant(w, w.p1, { doctorId: w.actors.docElsewhere.doctorId! }, ['labs']);
    await expect(requirePatientAccess(w.actors.docElsewhere, w.p1, 'labs', 'read')).resolves.toBe('consent');
    await expect(requirePatientAccess(w.actors.docElsewhere, w.p1, 'diagnoses', 'read')).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN', reason: 'NO_CONSENT', category: 'diagnoses' },
    });
  });
});
