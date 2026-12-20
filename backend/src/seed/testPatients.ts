/**
 * 100 extra synthetic patients for testing (`npm run db:seed:patients`).
 *
 * They are added to a database that already holds the demo world (`npm run db:seed`): the
 * hospitals, doctors and medicines come from there. Running it again only adds the patients that
 * are missing, so it is safe on the development database and never deletes anything.
 *
 * Everything is made up. The people are generated from fixed lists, so every run gives the same
 * names, emails and National IDs, and docs/TEST_PATIENTS.md can list them. Each National ID follows
 * the 14-digit format with a 9xx sequence number and a last digit of 7, like the demo seed's, and
 * belongs to no one.
 *
 * Like the demo seed, everything goes through the services: it is audited, National IDs are
 * encrypted and the consent rules apply. About a third share their record with Nile Valley, where
 * Dr Amal records a visit, a diagnosis and often an allergy, a long-term condition and a
 * prescription; a quarter share part of it with Dr Karim; a fifth with Alexandria Coastal.
 */
import { and, eq, gte, inArray, isNull, ne } from 'drizzle-orm';
import { isProduction } from '../config/env.js';
import { db } from '../db/client.js';
import { doctors, hospitals, medications, notifications, users } from '../db/schema/index.js';
import { setOtpSender } from '../services/auth/otpDelivery.js';
import { hashPassword } from '../services/auth/password.js';
import { registerPatient } from '../services/auth/service.js';
import type { Role } from '../services/auth/tokens.js';
import { loadActorProfile } from '../services/authz/policy.js';
import * as clinical from '../services/clinical/service.js';
import * as consents from '../services/consents/service.js';
import { GOVERNORATES } from '../services/crypto/nationalId.js';
import * as patientsService from '../services/patients/service.js';
import * as rx from '../services/prescriptions/service.js';
import type { Caller } from '../services/shared/caller.js';
import { DEMO_PASSWORD, SeedRefusedError } from './demo.js';

export const TEST_PATIENT_COUNT = 100;
const META = { ip: null, userAgent: 'seed:test-patients', requestId: null };
const ALL = ['demographics', 'encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'] as const;
const FOR_KARIM = ['demographics', 'diagnoses', 'prescriptions', 'allergies', 'chronic_conditions'] as const;
const FOR_ALEX = ['demographics', 'encounters', 'diagnoses', 'prescriptions', 'allergies', 'chronic_conditions'] as const;

const FEMALE = ['Aya', 'Nada', 'Salma', 'Habiba', 'Malak', 'Rana', 'Dina', 'Heba', 'Noha', 'Reem', 'Shaimaa', 'Yara', 'Esraa', 'Nourhan', 'Amira', 'Doaa', 'Marwa', 'Samar', 'Laila', 'Mai', 'Nermeen', 'Rehab', 'Sohaila', 'Zeinab', 'Ghada'];
const MALE = ['Ahmed', 'Mohamed', 'Mostafa', 'Khaled', 'Hassan', 'Amr', 'Karim', 'Tamer', 'Sherif', 'Hany', 'Walid', 'Ayman', 'Islam', 'Ziad', 'Omar', 'Yehia', 'Bassem', 'Ramy', 'Sameh', 'Adel', 'Hossam', 'Ehab', 'Mahmoud', 'Nader', 'Fady'];
const FAMILY = ['Abdelrahman', 'Saeed', 'Mansour', 'Fouad', 'Ragab', 'Shalaby', 'Hegazy', 'Zaki', 'Naguib', 'Soliman', 'Lotfy', 'Badawy', 'Gaber', 'Helmy', 'Kamel', 'Morsy', 'Nassar', 'Osman', 'Rizk', 'Tawfik', 'Wahba', 'Youssef', 'Zidan', 'Fahmy', 'Shoukry', 'Gamal', 'Atef', 'Darwish', 'Emam', 'Farag', 'Ghoneim'];
const GOV_CODES = ['01', '02', '03', '04', '11', '12', '13', '14', '15', '16', '17', '18', '19', '21', '22', '23', '24', '25', '26', '27', '28', '29', '31', '33', '88'];
const BLOOD = ['O+', 'A+', 'B+', 'O-', 'AB+', 'A-', 'B-', 'AB-'] as const;
const RELATIONS = ['Mother', 'Father', 'Spouse', 'Brother', 'Sister', 'Son', 'Daughter'];

/** What Dr Amal finds at the visit, and what she prescribes for it. */
const CONDITIONS = [
  { complaint: 'Headaches and high readings at a pharmacy', icd10: 'I10', name: 'Essential hypertension', chronic: true, med: 'amlodipine', dosage: '1 tablet', frequency: 'once a day', quantity: 30 },
  { complaint: 'Thirst and frequent urination', icd10: 'E11.9', name: 'Type 2 diabetes', chronic: true, med: 'metformin', dosage: '1 tablet', frequency: 'twice a day with meals', quantity: 60 },
  { complaint: 'Wheezing on exertion', icd10: 'J45.909', name: 'Asthma', chronic: true, med: 'salbutamol', dosage: '2 puffs', frequency: 'when needed, up to 4 times a day', quantity: 1, route: 'inhaled' },
  { complaint: 'Tiredness and weight gain', icd10: 'E03.9', name: 'Hypothyroidism', chronic: true, med: 'levothyroxine', dosage: '1 tablet', frequency: 'once a day before breakfast', quantity: 30 },
  { complaint: 'Routine check-up; raised cholesterol on a blood test', icd10: 'E78.5', name: 'Hyperlipidaemia', chronic: true, med: 'atorvastatin', dosage: '1 tablet', frequency: 'once a day at night', quantity: 30 },
  { complaint: 'Heartburn after meals', icd10: 'K21.9', name: 'Gastro-oesophageal reflux', chronic: false, med: 'omeprazole', dosage: '1 capsule', frequency: 'once a day before breakfast', quantity: 28, durationDays: 28 },
  { complaint: 'Cough with phlegm for a week', icd10: 'J20.9', name: 'Acute bronchitis', chronic: false, med: 'azithromycin', dosage: '1 tablet', frequency: 'once a day', quantity: 3, durationDays: 3 },
  { complaint: 'Sneezing and itchy eyes every spring', icd10: 'J30.9', name: 'Allergic rhinitis', chronic: false, med: 'cetirizine', dosage: '1 tablet', frequency: 'once a day', quantity: 30 },
  { complaint: 'Burning when passing urine', icd10: 'N39.0', name: 'Urinary tract infection', chronic: false, med: 'ciprofloxacin', dosage: '1 tablet', frequency: 'twice a day', quantity: 10, durationDays: 5 },
  { complaint: 'Fever and body aches for two days', icd10: 'B34.9', name: 'Viral infection', chronic: false, med: 'paracetamol', dosage: '1 tablet', frequency: 'every 8 hours if fever', quantity: 20, durationDays: 5 },
] as const;

/** None of these clash with the medicines above, so prescribing never trips the allergy check. */
const ALLERGIES = [
  { med: 'amoxicillin', allergen: null, severity: 'severe', reaction: 'Rash and swelling' },
  { med: 'ibuprofen', allergen: null, severity: 'moderate', reaction: 'Stomach pain and wheezing' },
  { med: null, allergen: 'Peanuts', severity: 'life_threatening', reaction: 'Throat swelling' },
  { med: null, allergen: 'House dust mite', severity: 'mild', reaction: 'Sneezing' },
  { med: null, allergen: 'Latex', severity: 'moderate', reaction: 'Itchy rash' },
  { med: 'aspirin', allergen: null, severity: 'severe', reaction: 'Hives' },
] as const;

export interface TestPatient {
  /** 1 to 100 */
  n: number;
  firstName: string;
  lastName: string;
  gender: 'male' | 'female';
  birthDate: string;
  governorate: string;
  nationalId: string;
  email: string;
  sharesWithNile: boolean;
  sharesWithKarim: boolean;
  sharesWithAlex: boolean;
  condition: (typeof CONDITIONS)[number] | null;
}

const pad = (v: number, width = 2) => String(v).padStart(width, '0');

/** The 100 test patients. Pure: the same list every time. */
export function testPatients(count = TEST_PATIENT_COUNT): TestPatient[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const gender = n % 2 === 0 ? 'male' : 'female';
    const firstName = (gender === 'female' ? FEMALE : MALE)[Math.floor(i / 2) % 25]!;
    const lastName = FAMILY[(i * 7) % FAMILY.length]!;
    // Born 1940–2007, spread over the months; day 1–28 is valid in every month.
    const birthDate = `${1940 + ((i * 17) % 68)}-${pad(1 + ((i * 5) % 12))}-${pad(1 + ((i * 11) % 28))}`;
    const gov = GOV_CODES[(i * 3) % GOV_CODES.length]!;
    const [y, m, d] = birthDate.split('-') as [string, string, string];
    // Sequence 900–999 (one per patient, so no two collide), sex digit, then a fixed 7.
    const nationalId = `${Number(y) >= 2000 ? '3' : '2'}${y.slice(2)}${m}${d}${gov}${900 + i}${gender === 'male' ? '1' : '2'}7`;
    const sharesWithNile = n % 3 === 1;
    return {
      n,
      firstName,
      lastName,
      gender,
      birthDate,
      governorate: GOVERNORATES[gov]!,
      nationalId,
      email: `patient${pad(n, 3)}@demo.test`,
      sharesWithNile,
      sharesWithKarim: n % 4 === 0,
      sharesWithAlex: n % 5 === 0,
      condition: sharesWithNile ? CONDITIONS[i % CONDITIONS.length]! : null,
    };
  });
}

export interface TestPatientsResult {
  created: number;
  skipped: number;
  patients: TestPatient[];
}

/** Adds the test patients that are missing. Needs the demo world; refuses in production. */
export async function seedTestPatients(count = TEST_PATIENT_COUNT): Promise<TestPatientsResult> {
  if (isProduction) throw new SeedRefusedError('Test patients are never added in production.');
  const staff = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(users)
    .where(inArray(users.email, ['dr.amal@demo.test', 'dr.karim@demo.test', 'mona.records@demo.test']));
  const [nile] = await db.select({ id: hospitals.id }).from(hospitals).where(eq(hospitals.licenseNumber, 'HOS-1001'));
  const [alex] = await db.select({ id: hospitals.id }).from(hospitals).where(eq(hospitals.licenseNumber, 'HOS-1002'));
  if (staff.length < 3 || !nile || !alex) {
    throw new SeedRefusedError('Add the demo world first (npm run db:seed): the test patients use its hospitals and doctors.');
  }
  const callerFor = async (email: string): Promise<Caller> => {
    const u = staff.find((s) => s.email === email)!;
    return { actor: await loadActorProfile({ userId: u.id, role: u.role as Role }), meta: META };
  };
  const drAmal = await callerFor('dr.amal@demo.test');
  const drKarim = await callerFor('dr.karim@demo.test');
  const mona = await callerFor('mona.records@demo.test');
  const [karimDoctor] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.userId, drKarim.actor.userId));

  const meds = await db.select({ id: medications.id, genericName: medications.genericName }).from(medications);
  const medId = (key: string) => {
    const name = { amlodipine: 'Amlodipine', metformin: 'Metformin', salbutamol: 'Salbutamol', levothyroxine: 'Levothyroxine', atorvastatin: 'Atorvastatin', omeprazole: 'Omeprazole', azithromycin: 'Azithromycin', cetirizine: 'Cetirizine', ciprofloxacin: 'Ciprofloxacin', paracetamol: 'Paracetamol', amoxicillin: 'Amoxicillin', ibuprofen: 'Ibuprofen', aspirin: 'Acetylsalicylic acid' }[key];
    const m = meds.find((x) => x.genericName === name);
    if (!m) throw new SeedRefusedError(`The medicine ${name} is missing; add the demo world first (npm run db:seed).`);
    return m.id;
  };

  const all = testPatients(count);
  const existing = new Set(
    (await db.select({ email: users.email }).from(users).where(inArray(users.email, all.map((p) => p.email)))).map((u) => u.email),
  );
  const missing = all.filter((p) => !existing.has(p.email));
  if (missing.length === 0) return { created: 0, skipped: all.length, patients: all };

  const startedAt = new Date();
  const demoHash = await hashPassword(DEMO_PASSWORD);
  const previousSender = setOtpSender(async () => {});
  try {
    for (const p of missing) {
      const r = await registerPatient(
        { nationalId: p.nationalId, email: p.email, password: DEMO_PASSWORD, firstName: p.firstName, lastName: p.lastName, consentToDataAggregation: true },
        META,
      );
      await db.update(users).set({ passwordHash: demoHash, status: 'active', emailVerifiedAt: new Date() }).where(eq(users.id, r.userId));
      const caller: Caller = { actor: await loadActorProfile({ userId: r.userId, role: 'patient' }), meta: META };
      const patientId = caller.actor.patientId!;
      const i = p.n - 1;

      // Contact details. Phone numbers 0100000xxxx are made up, like everything else here.
      await patientsService.updateMyProfile(caller, {
        phone: `0100000${pad(1000 + p.n, 4)}`,
        governorate: p.governorate,
        ...(p.n % 3 !== 0
          ? { emergencyContactName: `${(p.n % 2 === 0 ? FEMALE : MALE)[(i + 5) % 25]} ${p.lastName}`, emergencyContactPhone: `0100000${pad(5000 + p.n, 4)}`, emergencyContactRelation: RELATIONS[i % RELATIONS.length] }
          : {}),
      });

      if (p.sharesWithNile) await consents.grantConsent(caller, { granteeType: 'hospital', granteeId: nile.id, scopes: [...ALL] });
      if (p.sharesWithKarim) await consents.grantConsent(caller, { granteeType: 'doctor', granteeId: karimDoctor!.id, scopes: [...FOR_KARIM] });
      if (p.sharesWithAlex) await consents.grantConsent(caller, { granteeType: 'hospital', granteeId: alex.id, scopes: [...FOR_ALEX] });

      const c = p.condition;
      if (c) {
        // Mona records the blood type at the Nile Valley desk; Dr Amal sees them there.
        await patientsService.updatePatientDemographics(mona, patientId, { bloodType: BLOOD[i % BLOOD.length] });
        const daysAgo = 10 + ((i * 13) % 300);
        const occurredAt = new Date(Date.now() - daysAgo * 86_400_000);
        occurredAt.setUTCHours(8 + (i % 6), 0, 0, 0);
        const visit = await clinical.createEncounter(drAmal, { patientId, type: 'outpatient', hospitalId: nile.id, occurredAt: occurredAt.toISOString(), chiefComplaint: c.complaint });
        await clinical.addDiagnosis(drAmal, { patientId, encounterId: visit.id, icd10Code: c.icd10, description: c.name, status: 'confirmed', diagnosedAt: occurredAt.toISOString() });
        if (c.chronic) await clinical.addChronicCondition(drAmal, { patientId, conditionName: c.name, icd10Code: c.icd10, diagnosedOn: occurredAt.toISOString().slice(0, 10) });
        if (p.n % 2 === 0) {
          const a = ALLERGIES[i % ALLERGIES.length]!;
          await clinical.recordAllergy(drAmal, { patientId, ...(a.med ? { medicationId: medId(a.med) } : { allergen: a.allergen }), severity: a.severity, reaction: a.reaction });
        }
        if (p.n % 5 !== 0) {
          await rx.createPrescription(drAmal, {
            patientId,
            encounterId: visit.id,
            items: [{ medicationId: medId(c.med), dosage: c.dosage, frequency: c.frequency, quantity: c.quantity, ...('route' in c ? { route: c.route } : {}), ...('durationDays' in c ? { durationDays: c.durationDays } : {}) }],
          });
        }
      }
    }
  } finally {
    setOtpSender(previousSender);
  }

  // Each share notifies the doctor or the hospital's staff. A hundred of those would bury the demo
  // staff's real notifications, so the ones this run sent to staff are marked read. Patients' stay unread.
  const staffIds = db.select({ id: users.id }).from(users).where(ne(users.role, 'patient'));
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(inArray(notifications.userId, staffIds), gte(notifications.createdAt, startedAt), isNull(notifications.readAt)));

  return { created: missing.length, skipped: all.length - missing.length, patients: all };
}
