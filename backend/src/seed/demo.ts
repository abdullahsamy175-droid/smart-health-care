/**
 * Synthetic demo data for development and presentations (`npm run db:seed`).
 *
 * Everything here is made up: people, National IDs, licence numbers and clinical history.
 * National IDs only follow the 14-digit format so the app accepts them; they belong to no one.
 *
 * The data is created through the same services the API uses, so it is real data in every
 * other sense: each action is in the audit chain, National IDs are encrypted, prescriptions are
 * signed, patients get notifications, and the consent rules are enforced along the way.
 * The seed only fills an empty database; it refuses to run in production.
 */
import { count, eq } from 'drizzle-orm';
import { isProduction } from '../config/env.js';
import { db } from '../db/client.js';
import { hospitals, users } from '../db/schema/index.js';
import { bootstrapAdmin } from '../services/admin/bootstrap.js';
import * as admin from '../services/admin/service.js';
import { setOtpSender } from '../services/auth/otpDelivery.js';
import { hashPassword } from '../services/auth/password.js';
import { registerPatient } from '../services/auth/service.js';
import type { Role } from '../services/auth/tokens.js';
import { loadActorProfile } from '../services/authz/policy.js';
import * as clinical from '../services/clinical/service.js';
import * as consents from '../services/consents/service.js';
import * as appointments from '../services/appointments/service.js';
import * as emergencyCard from '../services/emergencyCard/service.js';
import { uploadFile } from '../services/files/service.js';
import * as patientsService from '../services/patients/service.js';
import * as rx from '../services/prescriptions/service.js';
import * as reminders from '../services/reminders/service.js';
import type { Caller } from '../services/shared/caller.js';
import { addDays, dateIn, zonedInstant } from '../lib/zonedTime.js';
import { syntheticPdf } from './pdf.js';

/** Every demo account uses this password. Development data only. */
export const DEMO_PASSWORD = 'Demo-Health-2026';
const ALL = ['demographics', 'encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'] as const;
const META = { ip: null, userAgent: 'seed:demo', requestId: null };

/** A format-valid synthetic National ID: century, birth date, governorate, sequence, gender digit, check digit. */
export function demoNationalId(birthDate: string, governorate: string, n: number, gender: 'male' | 'female'): string {
  const [y, m, d] = birthDate.split('-');
  const century = Number(y) >= 2000 ? '3' : '2';
  return `${century}${y!.slice(2)}${m}${d}${governorate}${String(900 + n)}${gender === 'male' ? '1' : '2'}7`;
}

const daysAgo = (days: number, hour = 10) => {
  const t = new Date(Date.now() - days * 86_400_000);
  t.setUTCHours(hour, 0, 0, 0);
  return t.toISOString();
};

/** A day ahead at a Cairo wall-clock time, for appointments ("in 3 days at 10:00"). */
const cairoDaysAhead = (days: number, time: string) => zonedInstant(addDays(dateIn(new Date(), 'Africa/Cairo'), days), time, 'Africa/Cairo').toISOString();

export class SeedRefusedError extends Error {}

export interface DemoAccount {
  role: Role;
  name: string;
  email: string;
  note: string;
}

export interface DemoSummary {
  accounts: DemoAccount[];
  /** Prescription codes a pharmacist can look up, with what each shows. */
  prescriptionCodes: Array<{ code: string; note: string }>;
}

export async function seedDemo(): Promise<DemoSummary> {
  if (isProduction) throw new SeedRefusedError('The demo seed never runs in production.');
  const [{ n: userCount }] = (await db.select({ n: count() }).from(users)) as [{ n: number }];
  const [{ n: hospitalCount }] = (await db.select({ n: count() }).from(hospitals)) as [{ n: number }];
  if (userCount > 0 || hospitalCount > 0) {
    throw new SeedRefusedError('The database already has data. The demo seed only fills an empty database.');
  }

  // Invitation and verification codes are not needed: demo accounts are activated directly.
  const previousSender = setOtpSender(async () => {});
  try {
    return await build();
  } finally {
    setOtpSender(previousSender);
  }
}

async function build(): Promise<DemoSummary> {
  const demoHash = await hashPassword(DEMO_PASSWORD);
  const accounts: DemoAccount[] = [];
  const activate = async (userId: string) => {
    await db.update(users).set({ passwordHash: demoHash, status: 'active', emailVerifiedAt: new Date() }).where(eq(users.id, userId));
  };
  const callerFor = async (userId: string, role: Role): Promise<Caller> => ({ actor: await loadActorProfile({ userId, role }), meta: META });

  // ── Admin and organisations ──────────────────────────────────────────────
  const boot = await bootstrapAdmin({ email: 'admin@demo.test', fullName: 'Hana Mostafa' });
  await activate(boot.userId);
  accounts.push({ role: 'admin', name: 'Hana Mostafa', email: 'admin@demo.test', note: 'Organisations, staff, emergency-access review, audit' });
  const asAdmin = await callerFor(boot.userId, 'admin');

  const nile = await admin.createHospital(asAdmin, { name: 'Nile Valley General Hospital', licenseNumber: 'HOS-1001', governorate: 'Cairo', city: 'Cairo', address: '12 Corniche St, Garden City' });
  const alex = await admin.createHospital(asAdmin, { name: 'Alexandria Coastal Medical Center', licenseNumber: 'HOS-1002', governorate: 'Alexandria', city: 'Alexandria', address: '45 Port Said St, Sporting' });
  const delta = await admin.createHospital(asAdmin, { name: 'Delta University Hospital', licenseNumber: 'HOS-1003', governorate: 'Dakahlia', city: 'Mansoura', address: 'Gomhoreya St, Mansoura' });
  for (const [h, names] of [
    [nile, ['Internal Medicine', 'Cardiology', 'Emergency', 'Laboratory']],
    [alex, ['Family Medicine', 'Endocrinology', 'Emergency']],
    [delta, ['Internal Medicine', 'Pulmonology', 'Paediatrics']],
  ] as const) {
    for (const name of names) await admin.createDepartment(asAdmin, { hospitalId: h.id, name });
  }
  const lotus = await admin.createPharmacy(asAdmin, { name: 'Lotus Pharmacy', licenseNumber: 'PH-2001', governorate: 'Cairo', city: 'Nasr City' });
  const seaBreeze = await admin.createPharmacy(asAdmin, { name: 'Sea Breeze Pharmacy', licenseNumber: 'PH-2002', governorate: 'Alexandria', city: 'Smouha' });

  const med: Record<string, string> = {};
  for (const [key, genericName, form, strength, atcCode] of [
    ['amoxicillin', 'Amoxicillin', 'capsule', '500 mg', 'J01CA04'],
    ['coamoxiclav', 'Amoxicillin/Clavulanic acid', 'tablet', '1 g', 'J01CR02'],
    ['azithromycin', 'Azithromycin', 'tablet', '500 mg', 'J01FA10'],
    ['ciprofloxacin', 'Ciprofloxacin', 'tablet', '500 mg', 'J01MA02'],
    ['paracetamol', 'Paracetamol', 'tablet', '500 mg', 'N02BE01'],
    ['ibuprofen', 'Ibuprofen', 'tablet', '400 mg', 'M01AE01'],
    ['aspirin', 'Acetylsalicylic acid', 'tablet', '75 mg', 'B01AC06'],
    ['metformin', 'Metformin', 'tablet', '850 mg', 'A10BA02'],
    ['glargine', 'Insulin glargine', 'injection', '100 U/mL', 'A10AE04'],
    ['amlodipine', 'Amlodipine', 'tablet', '5 mg', 'C08CA01'],
    ['lisinopril', 'Lisinopril', 'tablet', '10 mg', 'C09AA03'],
    ['atorvastatin', 'Atorvastatin', 'tablet', '20 mg', 'C10AA05'],
    ['warfarin', 'Warfarin', 'tablet', '5 mg', 'B01AA03'],
    ['omeprazole', 'Omeprazole', 'capsule', '20 mg', 'A02BC01'],
    ['salbutamol', 'Salbutamol', 'inhaler', '100 mcg/dose', 'R03AC02'],
    ['cetirizine', 'Cetirizine', 'tablet', '10 mg', 'R06AE07'],
    ['levothyroxine', 'Levothyroxine', 'tablet', '50 mcg', 'H03AA01'],
  ] as const) {
    med[key] = (await admin.createMedication(asAdmin, { genericName, form, strength, atcCode })).id;
  }

  // ── Staff (invited through the admin service, then activated with the demo password) ──
  const staff = async (input: Record<string, unknown> & { email: string; fullName: string; role: Role }, note: string) => {
    const u = await admin.createStaffAccount(asAdmin, input);
    await activate(u.id);
    accounts.push({ role: input.role, name: input.fullName, email: input.email, note });
    return callerFor(u.id, input.role);
  };
  const drAmal = await staff({ role: 'doctor', email: 'dr.amal@demo.test', fullName: 'Dr Amal Hassan', specialty: 'Internal Medicine', licenseNumber: 'DOC-3001', hospitalIds: [nile.id, delta.id] }, 'Internal Medicine; Nile Valley and Delta University');
  const drKarim = await staff({ role: 'doctor', email: 'dr.karim@demo.test', fullName: 'Dr Karim Fathy', specialty: 'Cardiology', licenseNumber: 'DOC-3002', hospitalIds: [nile.id] }, 'Cardiology; Nile Valley');
  const drLaila = await staff({ role: 'doctor', email: 'dr.laila@demo.test', fullName: 'Dr Laila Nasser', specialty: 'Family Medicine', licenseNumber: 'DOC-3003', hospitalIds: [alex.id] }, 'Family Medicine; Alexandria Coastal');
  const drTarek = await staff({ role: 'doctor', email: 'dr.tarek@demo.test', fullName: 'Dr Tarek Saleh', specialty: 'Endocrinology', licenseNumber: 'DOC-3004' }, 'Endocrinology; private clinic, no hospital');
  const drNour = await staff({ role: 'doctor', email: 'dr.nour@demo.test', fullName: 'Dr Nour Ibrahim', specialty: 'Emergency Medicine', licenseNumber: 'DOC-3005', hospitalIds: [nile.id] }, 'Emergency; Nile Valley (used emergency access once)');
  const mona = await staff({ role: 'hospital_staff', email: 'mona.records@demo.test', fullName: 'Mona Records', hospitalId: nile.id, jobTitle: 'Medical records officer' }, 'Records and intake; Nile Valley');
  const ahmed = await staff({ role: 'hospital_staff', email: 'ahmed.lab@demo.test', fullName: 'Ahmed Lab', hospitalId: nile.id, jobTitle: 'Laboratory technician' }, 'Lab results; Nile Valley');
  const rania = await staff({ role: 'hospital_staff', email: 'rania.desk@demo.test', fullName: 'Rania Desk', hospitalId: alex.id, jobTitle: 'Reception' }, 'Intake; Alexandria Coastal');
  const omar = await staff({ role: 'pharmacist', email: 'omar.pharm@demo.test', fullName: 'Omar Farouk', pharmacyId: lotus.id, licenseNumber: 'PHA-4001' }, 'Lotus Pharmacy, Cairo');
  await staff({ role: 'pharmacist', email: 'yasmin.pharm@demo.test', fullName: 'Yasmin Adel', pharmacyId: seaBreeze.id, licenseNumber: 'PHA-4002' }, 'Sea Breeze Pharmacy, Alexandria');
  // Invited but not activated yet, so the admin console has an invitation waiting. Cannot sign in.
  await admin.createStaffAccount(asAdmin, { role: 'doctor', email: 'dr.hany@demo.test', fullName: 'Dr Hany Samir', specialty: 'Paediatrics', licenseNumber: 'DOC-3006', hospitalIds: [delta.id] });

  // ── Patients ─────────────────────────────────────────────────────────────
  const patientAccount = async (n: number, first: string, last: string, birthDate: string, gov: string, gender: 'male' | 'female', note: string) => {
    const email = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + '@demo.test';
    const r = await registerPatient(
      { nationalId: demoNationalId(birthDate, gov, n, gender), email, password: DEMO_PASSWORD, firstName: first, lastName: last, consentToDataAggregation: true },
      META,
    );
    await activate(r.userId);
    accounts.push({ role: 'patient', name: `${first} ${last}`, email, note });
    const caller = await callerFor(r.userId, 'patient');
    return { caller, id: caller.actor.patientId! };
  };
  const sara = await patientAccount(1, 'Sara', 'Ali', '1990-03-14', '01', 'female', 'Asthma; severe amoxicillin allergy; shares with Nile Valley and Dr Karim');
  const youssef = await patientAccount(2, 'Youssef', 'Adel', '1985-07-02', '21', 'male', 'Type 2 diabetes and hypertension; lab report PDF; partly dispensed prescription');
  const mariam = await patientAccount(3, 'Mariam', 'Khaled', '1998-11-20', '02', 'female', 'Bronchitis at Alexandria Coastal; one cancelled prescription');
  const mahmoud = await patientAccount(4, 'Mahmoud', 'Ibrahim', '1958-01-09', '12', 'male', 'Atrial fibrillation on warfarin; was seen under emergency access');
  const fatma = await patientAccount(5, 'Fatma', 'Hassan', '1972-05-30', '01', 'female', 'Hypothyroidism; revoked one doctor’s access');
  await patientAccount(6, 'Omar', 'Sherif', '2001-09-17', '21', 'male', 'New account with an empty record');

  const grant = (p: { caller: Caller }, granteeType: 'doctor' | 'hospital' | 'pharmacy', granteeId: string, scopes: readonly string[] = ALL) =>
    consents.grantConsent(p.caller, { granteeType, granteeId, scopes: [...scopes] });

  // Sara: asthma, followed at Nile Valley; cardiology review with Dr Karim.
  await grant(sara, 'hospital', nile.id);
  await grant(sara, 'doctor', drKarim.actor.doctorId!, ['demographics', 'diagnoses', 'prescriptions', 'allergies', 'chronic_conditions']);
  await patientsService.updateMyProfile(sara.caller, { governorate: 'Cairo', emergencyContactName: 'Ali Mahmoud', emergencyContactRelation: 'Father' });
  const saraVisit = await clinical.createEncounter(drAmal, { patientId: sara.id, type: 'outpatient', hospitalId: nile.id, occurredAt: daysAgo(120), chiefComplaint: 'Wheezing and night cough for 3 weeks', notes: 'Expiratory wheeze both lungs. Peak flow 70% predicted.' });
  await clinical.addDiagnosis(drAmal, { patientId: sara.id, encounterId: saraVisit.id, icd10Code: 'J45.40', description: 'Moderate persistent asthma', status: 'confirmed', diagnosedAt: daysAgo(120) });
  await clinical.addChronicCondition(drAmal, { patientId: sara.id, conditionName: 'Asthma', icd10Code: 'J45.40', diagnosedOn: daysAgo(120).slice(0, 10) });
  await clinical.recordAllergy(drAmal, { patientId: sara.id, medicationId: med.amoxicillin, severity: 'severe', reaction: 'Hives and lip swelling (2019)' });
  await clinical.recordAllergy(drAmal, { patientId: sara.id, allergen: 'House dust mite', severity: 'mild', reaction: 'Sneezing' });
  const saraInhaler = await rx.createPrescription(drAmal, { patientId: sara.id, encounterId: saraVisit.id, items: [{ medicationId: med.salbutamol, dosage: '2 puffs', frequency: 'when needed, up to 4 times a day', route: 'inhaled', quantity: 1 }] });
  await rx.dispensePrescription(await callerFor(omar.actor.userId, 'pharmacist'), { code: saraInhaler.prescription.publicCode, items: [{ prescriptionItemId: saraInhaler.prescription.items[0]!.id, quantity: 1 }] });
  const saraFollowUp = await clinical.createEncounter(drKarim, { patientId: sara.id, type: 'follow_up', hospitalId: nile.id, occurredAt: daysAgo(9), chiefComplaint: 'Palpitations after starting inhaler' });
  // Waiting in the Nile Valley lab's queue (step 3.6).
  await clinical.orderLab(drKarim, { patientId: sara.id, encounterId: saraFollowUp.id, hospitalId: nile.id, testName: 'Complete blood count and thyroid function' });
  const saraFever = await rx.createPrescription(drKarim, { patientId: sara.id, items: [{ medicationId: med.paracetamol, dosage: '1 tablet', frequency: 'every 8 hours if fever', quantity: 20, durationDays: 5 }] });

  // Youssef: diabetes and hypertension with a private endocrinologist and Nile Valley.
  await grant(youssef, 'doctor', drTarek.actor.doctorId!);
  await grant(youssef, 'hospital', nile.id, ['demographics', 'encounters', 'diagnoses', 'labs', 'prescriptions', 'allergies', 'chronic_conditions']);
  await grant(youssef, 'pharmacy', lotus.id, ['demographics', 'prescriptions']);
  const yVisit = await clinical.createEncounter(drTarek, { patientId: youssef.id, type: 'outpatient', occurredAt: daysAgo(200), chiefComplaint: 'Thirst and frequent urination', notes: 'Random glucose 260 mg/dL.' });
  await clinical.addDiagnosis(drTarek, { patientId: youssef.id, encounterId: yVisit.id, icd10Code: 'E11.9', description: 'Type 2 diabetes mellitus without complications', status: 'confirmed', diagnosedAt: daysAgo(200) });
  await clinical.addChronicCondition(drTarek, { patientId: youssef.id, conditionName: 'Type 2 diabetes mellitus', icd10Code: 'E11.9', diagnosedOn: daysAgo(200).slice(0, 10) });
  await clinical.addChronicCondition(drKarim, { patientId: youssef.id, conditionName: 'Essential hypertension', icd10Code: 'I10', diagnosedOn: daysAgo(400).slice(0, 10) });
  const yLabVisit = await clinical.createEncounter(drKarim, { patientId: youssef.id, type: 'follow_up', hospitalId: nile.id, occurredAt: daysAgo(14), chiefComplaint: 'Diabetes and blood pressure review' });
  const hba1c = await clinical.orderLab(drKarim, { patientId: youssef.id, encounterId: yLabVisit.id, hospitalId: nile.id, testName: 'HbA1c and lipid profile' });
  const pdf = syntheticPdf([
    'Nile Valley General Hospital - Laboratory (SYNTHETIC DEMO)',
    'Patient: Youssef Adel        Test: HbA1c and lipid profile',
    'HbA1c: 7.9 %   (reference 4.0 - 5.6)   HIGH',
    'LDL cholesterol: 142 mg/dL   (reference < 100)   HIGH',
    'HDL cholesterol: 41 mg/dL   (reference > 40)',
    'This document is synthetic demo data and describes no real person.',
  ]);
  const file = await uploadFile(ahmed, { patientId: youssef.id, category: 'labs', declaredType: 'application/pdf', fileName: 'hba1c-lipids.pdf', bytes: pdf });
  await clinical.recordLabResults(ahmed, {
    patientId: youssef.id,
    labReportId: hba1c.id,
    fileId: file.id,
    summary: 'Diabetes not at target; raised LDL.',
    results: [
      { analyte: 'HbA1c', value: '7.9', unit: '%', referenceRange: '4.0-5.6', flag: 'high' },
      { analyte: 'LDL cholesterol', value: '142', unit: 'mg/dL', referenceRange: '<100', flag: 'high' },
      { analyte: 'HDL cholesterol', value: '41', unit: 'mg/dL', referenceRange: '>40', flag: 'normal' },
    ],
  });
  const yRx = await rx.createPrescription(drTarek, {
    patientId: youssef.id,
    items: [
      { medicationId: med.metformin, dosage: '1 tablet', frequency: 'twice daily with meals', quantity: 60, durationDays: 30 },
      { medicationId: med.amlodipine, dosage: '1 tablet', frequency: 'once daily', quantity: 30, durationDays: 30 },
      { medicationId: med.atorvastatin, dosage: '1 tablet', frequency: 'once daily at night', quantity: 30, durationDays: 30 },
    ],
    notes: 'Review HbA1c in 3 months.',
  });
  const omarCaller = await callerFor(omar.actor.userId, 'pharmacist');
  await rx.dispensePrescription(omarCaller, {
    code: yRx.prescription.publicCode,
    items: [
      { prescriptionItemId: yRx.prescription.items[0]!.id, quantity: 60 },
      { prescriptionItemId: yRx.prescription.items[1]!.id, quantity: 30 },
    ],
    notes: 'Atorvastatin out of stock; patient will return.',
  });

  // Mariam: acute bronchitis in Alexandria; first prescription cancelled for a wrong dose.
  await grant(mariam, 'hospital', alex.id);
  const mVisit = await clinical.createEncounter(drLaila, { patientId: mariam.id, type: 'outpatient', hospitalId: alex.id, occurredAt: daysAgo(3), chiefComplaint: 'Productive cough and fever for 5 days' });
  await clinical.addDiagnosis(drLaila, { patientId: mariam.id, encounterId: mVisit.id, icd10Code: 'J20.9', description: 'Acute bronchitis, unspecified', status: 'provisional' });
  const wrong = await rx.createPrescription(drLaila, { patientId: mariam.id, encounterId: mVisit.id, items: [{ medicationId: med.azithromycin, dosage: '2 tablets', frequency: 'once daily', quantity: 6, durationDays: 3 }] });
  await rx.cancelPrescription(drLaila, { id: wrong.prescription.id, reason: 'Wrong dose; reissued' });
  const right = await rx.createPrescription(drLaila, {
    patientId: mariam.id,
    encounterId: mVisit.id,
    items: [
      { medicationId: med.azithromycin, dosage: '1 tablet', frequency: 'once daily', quantity: 3, durationDays: 3 },
      { medicationId: med.paracetamol, dosage: '1 tablet', frequency: 'every 8 hours if fever', quantity: 10 },
    ],
  });

  // Mahmoud: AF on warfarin at Delta; brought unconscious to Nile Valley, where nobody had
  // his consent, so the emergency doctor used break-glass. The admin reviewed it.
  await grant(mahmoud, 'hospital', delta.id);
  await clinical.addChronicCondition(drAmal, { patientId: mahmoud.id, conditionName: 'Atrial fibrillation', icd10Code: 'I48.91', diagnosedOn: daysAgo(900).slice(0, 10) });
  await clinical.addChronicCondition(drAmal, { patientId: mahmoud.id, conditionName: 'Chronic obstructive pulmonary disease', icd10Code: 'J44.9', diagnosedOn: daysAgo(1500).slice(0, 10) });
  await clinical.recordAllergy(drAmal, { patientId: mahmoud.id, medicationId: med.ibuprofen, severity: 'moderate', reaction: 'Stomach bleeding while on warfarin' });
  await clinical.createEncounter(drAmal, { patientId: mahmoud.id, type: 'outpatient', hospitalId: delta.id, occurredAt: daysAgo(60), chiefComplaint: 'INR check', notes: 'INR 2.6, in range.' });
  await rx.createPrescription(drAmal, { patientId: mahmoud.id, items: [{ medicationId: med.warfarin, dosage: '1 tablet', frequency: 'once daily in the evening', quantity: 30, durationDays: 30 }] });
  const bg = await consents.invokeBreakGlass(drNour, { patientId: mahmoud.id, reason: 'Brought in unconscious after a fall; need anticoagulant history before CT and possible surgery.', durationMinutes: 60 });
  await clinical.createEncounter(drNour, { patientId: mahmoud.id, type: 'emergency', hospitalId: nile.id, occurredAt: new Date(Date.now() - 30 * 60_000).toISOString(), chiefComplaint: 'Fall with head injury, on warfarin', notes: 'CT head: no bleed. Observation 24 h.' });
  await admin.reviewBreakGlass(asAdmin, { id: bg.id, outcome: 'justified', notes: 'Unconscious patient on anticoagulants; access appropriate.' });

  // Fatma: gave a doctor access, then took it back.
  await grant(fatma, 'hospital', nile.id, ['demographics', 'encounters', 'diagnoses', 'prescriptions', 'chronic_conditions']);
  const fKarim = await grant(fatma, 'doctor', drKarim.actor.doctorId!);
  await clinical.addChronicCondition(drAmal, { patientId: fatma.id, conditionName: 'Hypothyroidism', icd10Code: 'E03.9', diagnosedOn: daysAgo(700).slice(0, 10) });
  await rx.createPrescription(drAmal, { patientId: fatma.id, items: [{ medicationId: med.levothyroxine, dosage: '1 tablet', frequency: 'once daily before breakfast', quantity: 30, durationDays: 30 }] });
  await consents.revokeConsent(fatma.caller, fKarim.id);
  // Then Dr Karim opened her record under emergency access. Not reviewed yet: the admin's queue.
  await consents.invokeBreakGlass(drKarim, { patientId: fatma.id, reason: 'Fainted in the cardiology waiting area; need her current medicines and conditions.', durationMinutes: 30 });

  // ── Phase 4: emergency card, appointments, medicine reminders ────────────
  // Sara carries an emergency QR card showing everything it can.
  await emergencyCard.createEmergencyCard(sara.caller, { shows: [...emergencyCard.CARD_FIELDS] });
  // Sara asked Dr Karim for a follow-up at Nile Valley: waiting for him or the Nile Valley desk.
  await appointments.requestAppointment(sara.caller, { doctorId: drKarim.actor.doctorId!, hospitalId: nile.id, start: cairoDaysAhead(3, '10:00'), reason: 'Follow-up on palpitations and blood test results' });
  // Youssef asked Dr Tarek (private clinic); Dr Tarek confirmed another time with a note.
  const yAppt = await appointments.requestAppointment(youssef.caller, { doctorId: drTarek.actor.doctorId!, start: cairoDaysAhead(5, '18:00'), reason: 'HbA1c and medicine review' });
  await appointments.confirmAppointment(drTarek, yAppt.id, { start: cairoDaysAhead(6, '17:30'), note: 'The clinic is closed that evening; the next day at 17:30 instead.' });
  // Mahmoud's check-up with Dr Karim at Nile Valley, confirmed by the desk at the time he asked.
  const mAppt = await appointments.requestAppointment(mahmoud.caller, { doctorId: drKarim.actor.doctorId!, hospitalId: nile.id, start: cairoDaysAhead(2, '11:30'), reason: 'Heart rhythm check after the fall' });
  await appointments.confirmAppointment(mona, mAppt.id, {});
  // Sara set reminders for her paracetamol course.
  await reminders.setReminder(sara.caller, { prescriptionItemId: saraFever.prescription.items[0]!.id, times: ['06:00', '14:00', '22:00'], timeZone: 'Africa/Cairo' });

  // Patients registered at the hospital desk, without an app account.
  const ali = await patientsService.registerPatientAtIntake(mona, {
    nationalId: demoNationalId('1966-12-05', '01', 7, 'male'),
    firstName: 'Ali',
    lastName: 'Mostafa',
    bloodType: 'O+',
    governorate: 'Cairo',
    emergencyContactName: 'Samira Mostafa',
    emergencyContactRelation: 'Wife',
    consentAttested: true,
    consentScopes: [...ALL],
  });
  const aliVisit = await clinical.createEncounter(mona, { patientId: ali.patientId, type: 'emergency', doctorId: drNour.actor.doctorId!, occurredAt: daysAgo(1, 22), chiefComplaint: 'Chest pain at rest for 1 hour' });
  await clinical.orderLab(drNour, { patientId: ali.patientId, encounterId: aliVisit.id, hospitalId: nile.id, testName: 'High-sensitivity troponin (repeat at 3 hours)' });
  await clinical.addDiagnosis(drNour, { patientId: ali.patientId, icd10Code: 'I20.0', description: 'Unstable angina', status: 'provisional', diagnosedAt: daysAgo(1, 23) });
  await clinical.recordAllergy(drNour, { patientId: ali.patientId, medicationId: med.aspirin, severity: 'life_threatening', reaction: 'Bronchospasm' });
  // Aspirin is still clinically indicated: the safety check blocks it, the doctor overrides with a reason.
  const aliRx = await rx.createPrescription(drNour, {
    patientId: ali.patientId,
    items: [{ medicationId: med.aspirin, dosage: '1 tablet', frequency: 'once daily', quantity: 30 }],
    overrideReason: 'Cardiology advised supervised low-dose aspirin after desensitisation in hospital.',
  });

  // Hoda was registered at the Alexandria desk, then later created her own account with the
  // same National ID, which linked her to that record.
  const hodaNid = demoNationalId('1980-04-22', '02', 8, 'female');
  await patientsService.registerPatientAtIntake(rania, { nationalId: hodaNid, firstName: 'Hoda', lastName: 'Samir', governorate: 'Alexandria', consentAttested: true });
  const hodaReg = await registerPatient({ nationalId: hodaNid, email: 'hoda.samir@demo.test', password: DEMO_PASSWORD, firstName: 'Hoda', lastName: 'Samir', consentToDataAggregation: true }, META);
  await activate(hodaReg.userId);
  accounts.push({ role: 'patient', name: 'Hoda Samir', email: 'hoda.samir@demo.test', note: 'Registered at a hospital desk first, then signed up (record linked)' });

  return {
    accounts,
    prescriptionCodes: [
      { code: saraFever.prescription.publicCode, note: 'Sara Ali: paracetamol, ready to dispense' },
      { code: yRx.prescription.publicCode, note: 'Youssef Adel: partly dispensed (atorvastatin still due)' },
      { code: right.prescription.publicCode, note: 'Mariam Khaled: antibiotic + paracetamol, ready to dispense' },
      { code: aliRx.prescription.publicCode, note: 'Ali Mostafa: allergy alert shown to the pharmacist' },
      { code: wrong.prescription.publicCode, note: 'Mariam Khaled: cancelled, refused at the pharmacy' },
    ],
  };
}
