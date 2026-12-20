/**
 * Reading a patient's record, one section (record category) at a time.
 * Every section read is checked by the consent policy and written to the audit chain,
 * so the patient can later see who read which part of their record and on what basis.
 */
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  diagnoses,
  doctors,
  encounters,
  files,
  hospitals,
  labReports,
  labResults,
  medications,
  patientAllergies,
  patientChronicConditions,
  patients,
  pharmacies,
  prescriptionDispensations,
  prescriptionItems,
  prescriptions,
  users,
} from '../../db/schema/index.js';
import { nationalIdCrypto } from '../crypto/index.js';
import { maskNationalId } from '../crypto/nationalId.js';
import { type AccessBasis, type RecordCategory, requirePatientAccess } from '../authz/policy.js';
import { audit, type Caller } from '../shared/caller.js';
import { notFound } from '../shared/validation.js';

export interface Paging {
  limit: number;
  offset: number;
}

/** Checks access, audits the read, then loads. */
export async function readSection<T>(
  caller: Caller,
  patientId: string,
  section: RecordCategory,
  load: () => Promise<T>,
  extra: Record<string, unknown> = {},
): Promise<T> {
  const basis = await requirePatientAccess(caller.actor, patientId, section, 'read');
  await auditRead(caller, patientId, section, basis, extra);
  return load();
}

export function auditRead(caller: Caller, patientId: string, section: string, basis: AccessBasis | 'prescription_code', extra: Record<string, unknown> = {}) {
  return audit(db, caller, {
    action: 'read',
    entityType: 'patient_record',
    entityId: patientId,
    patientId,
    details: { section, basis, ...extra },
  });
}

export async function patientExists(patientId: string): Promise<boolean> {
  const [p] = await db.select({ id: patients.id }).from(patients).where(eq(patients.id, patientId));
  return Boolean(p);
}

export async function requirePatient(patientId: string) {
  const [p] = await db.select().from(patients).where(eq(patients.id, patientId));
  if (!p) throw notFound('Patient');
  return p;
}

export type PatientRow = typeof patients.$inferSelect;

export function toDemographics(p: PatientRow) {
  return {
    patientId: p.id,
    nationalIdMasked: maskNationalId(nationalIdCrypto.decrypt(p.nationalIdEncrypted)),
    firstName: p.firstName,
    lastName: p.lastName,
    dateOfBirth: p.dateOfBirth,
    gender: p.gender,
    bloodType: p.bloodType,
    phone: p.phone,
    governorate: p.governorate,
    address: p.address,
    emergencyContact: p.emergencyContactName
      ? { name: p.emergencyContactName, phone: p.emergencyContactPhone, relation: p.emergencyContactRelation }
      : null,
    hasAccount: p.userId !== null,
    updatedAt: p.updatedAt,
  };
}

// ── Section loaders (no access checks: call through readSection) ───────────

export const loadDemographics = async (patientId: string) => toDemographics(await requirePatient(patientId));

const encounterQuery = () =>
  db
    .select({
      id: encounters.id,
      patientId: encounters.patientId,
      type: encounters.type,
      occurredAt: encounters.occurredAt,
      chiefComplaint: encounters.chiefComplaint,
      notes: encounters.notes,
      externalRef: encounters.externalRef,
      doctorId: encounters.doctorId,
      doctorName: users.fullName,
      hospitalId: encounters.hospitalId,
      hospitalName: hospitals.name,
      createdAt: encounters.createdAt,
    })
    .from(encounters)
    .leftJoin(doctors, eq(doctors.id, encounters.doctorId))
    .leftJoin(users, eq(users.id, doctors.userId))
    .leftJoin(hospitals, eq(hospitals.id, encounters.hospitalId));

export function loadEncounters(patientId: string, page: Paging) {
  return encounterQuery()
    .where(eq(encounters.patientId, patientId))
    .orderBy(desc(encounters.occurredAt))
    .limit(page.limit)
    .offset(page.offset);
}

export const loadEncounterById = async (id: string) => (await encounterQuery().where(eq(encounters.id, id)))[0]!;

const diagnosisQuery = () =>
  db
    .select({
      id: diagnoses.id,
      patientId: diagnoses.patientId,
      encounterId: diagnoses.encounterId,
      icd10Code: diagnoses.icd10Code,
      description: diagnoses.description,
      status: diagnoses.status,
      diagnosedAt: diagnoses.diagnosedAt,
      notes: diagnoses.notes,
      doctorId: diagnoses.doctorId,
      doctorName: users.fullName,
      // The hospital of the visit it was made in, if any.
      hospitalName: hospitals.name,
    })
    .from(diagnoses)
    .innerJoin(doctors, eq(doctors.id, diagnoses.doctorId))
    .innerJoin(users, eq(users.id, doctors.userId))
    .leftJoin(encounters, eq(encounters.id, diagnoses.encounterId))
    .leftJoin(hospitals, eq(hospitals.id, encounters.hospitalId));

export function loadDiagnoses(patientId: string, page: Paging) {
  return diagnosisQuery()
    .where(eq(diagnoses.patientId, patientId))
    .orderBy(desc(diagnoses.diagnosedAt))
    .limit(page.limit)
    .offset(page.offset);
}

export const loadDiagnosisById = async (id: string) => (await diagnosisQuery().where(eq(diagnoses.id, id)))[0]!;

const allergyQuery = () =>
  db
    .select({
      id: patientAllergies.id,
      allergen: patientAllergies.allergen,
      medicationId: patientAllergies.medicationId,
      medicationName: medications.genericName,
      reaction: patientAllergies.reaction,
      severity: patientAllergies.severity,
      isActive: patientAllergies.isActive,
      createdAt: patientAllergies.createdAt,
    })
    .from(patientAllergies)
    .leftJoin(medications, eq(medications.id, patientAllergies.medicationId));

export function loadAllergies(patientId: string) {
  return allergyQuery()
    .where(eq(patientAllergies.patientId, patientId))
    .orderBy(desc(patientAllergies.isActive), asc(patientAllergies.allergen));
}

export const loadAllergyById = async (id: string) => (await allergyQuery().where(eq(patientAllergies.id, id)))[0]!;

export function loadChronicConditions(patientId: string) {
  return db
    .select()
    .from(patientChronicConditions)
    .where(eq(patientChronicConditions.patientId, patientId))
    .orderBy(desc(patientChronicConditions.isActive), asc(patientChronicConditions.conditionName));
}

const labReportQuery = () =>
  db
    .select({
      id: labReports.id,
      patientId: labReports.patientId,
      encounterId: labReports.encounterId,
      testName: labReports.testName,
      status: labReports.status,
      orderedAt: labReports.orderedAt,
      resultedAt: labReports.resultedAt,
      summary: labReports.summary,
      fileId: labReports.fileId,
      hospitalId: labReports.hospitalId,
      hospitalName: hospitals.name,
      orderedByDoctorId: labReports.orderedByDoctorId,
    })
    .from(labReports)
    .leftJoin(hospitals, eq(hospitals.id, labReports.hospitalId));

export async function loadLabReports(patientId: string, page: Paging) {
  const reports = await labReportQuery()
    .where(eq(labReports.patientId, patientId))
    .orderBy(desc(labReports.orderedAt))
    .limit(page.limit)
    .offset(page.offset);
  return attachLabResults(reports);
}

/** Lab tests ordered at these hospitals and not yet resulted, oldest first (the queue to work through). */
export async function loadOpenLabOrders(hospitalIds: string[]) {
  if (hospitalIds.length === 0) return [];
  const reports = await labReportQuery()
    .where(and(inArray(labReports.hospitalId, hospitalIds), inArray(labReports.status, ['ordered', 'in_progress'])))
    .orderBy(asc(labReports.orderedAt))
    .limit(200);
  return attachLabResults(reports);
}

export const loadLabReportById = async (id: string) => (await attachLabResults(await labReportQuery().where(eq(labReports.id, id))))[0]!;

export async function attachLabResults<R extends { id: string }>(reports: R[]) {
  if (reports.length === 0) return [];
  const results = await db
    .select()
    .from(labResults)
    .where(inArray(labResults.labReportId, reports.map((r) => r.id)))
    .orderBy(asc(labResults.createdAt), asc(labResults.analyte));
  return reports.map((r) => ({
    ...r,
    results: results
      .filter((x) => x.labReportId === r.id)
      .map((x) => ({ ...x, numericValue: x.numericValue === null ? null : Number(x.numericValue) })),
  }));
}

/** Issued or partly dispensed prescriptions past their expiry are shown as expired. */
export const effectiveStatus = (p: { status: string; expiresAt: Date }, now = Date.now()) =>
  (p.status === 'issued' || p.status === 'partially_dispensed') && p.expiresAt.getTime() <= now ? 'expired' : p.status;

const prescriptionColumns = {
  id: prescriptions.id,
  publicCode: prescriptions.publicCode,
  patientId: prescriptions.patientId,
  doctorId: prescriptions.doctorId,
  doctorName: users.fullName,
  encounterId: prescriptions.encounterId,
  status: prescriptions.status,
  issuedAt: prescriptions.issuedAt,
  expiresAt: prescriptions.expiresAt,
  notes: prescriptions.notes,
  signature: prescriptions.signature,
  cancelledAt: prescriptions.cancelledAt,
  cancelReason: prescriptions.cancelReason,
};

type PrescriptionWhere = { patientId: string } | { id: string } | { doctorId: string; patientIds: string[] };

const prescriptionFilter = (where: PrescriptionWhere) =>
  'id' in where
    ? eq(prescriptions.id, where.id)
    : 'doctorId' in where
      ? and(eq(prescriptions.doctorId, where.doctorId), inArray(prescriptions.patientId, where.patientIds))
      : eq(prescriptions.patientId, where.patientId);

export async function loadPrescriptions(where: PrescriptionWhere, page: Paging = { limit: 50, offset: 0 }) {
  if ('patientIds' in where && where.patientIds.length === 0) return [];
  const rows = await db
    .select({ ...prescriptionColumns, hospitalName: hospitals.name })
    .from(prescriptions)
    .innerJoin(doctors, eq(doctors.id, prescriptions.doctorId))
    .innerJoin(users, eq(users.id, doctors.userId))
    .leftJoin(encounters, eq(encounters.id, prescriptions.encounterId))
    .leftJoin(hospitals, eq(hospitals.id, encounters.hospitalId))
    .where(prescriptionFilter(where))
    .orderBy(desc(prescriptions.issuedAt))
    .limit(page.limit)
    .offset(page.offset);
  if (rows.length === 0) return [];
  const items = await db
    .select({
      id: prescriptionItems.id,
      prescriptionId: prescriptionItems.prescriptionId,
      medicationId: prescriptionItems.medicationId,
      genericName: medications.genericName,
      brandName: medications.brandName,
      form: medications.form,
      strength: medications.strength,
      dosage: prescriptionItems.dosage,
      frequency: prescriptionItems.frequency,
      route: prescriptionItems.route,
      durationDays: prescriptionItems.durationDays,
      quantity: prescriptionItems.quantity,
      dispensedQuantity: prescriptionItems.dispensedQuantity,
      instructions: prescriptionItems.instructions,
    })
    .from(prescriptionItems)
    .innerJoin(medications, eq(medications.id, prescriptionItems.medicationId))
    .where(inArray(prescriptionItems.prescriptionId, rows.map((r) => r.id)))
    .orderBy(asc(prescriptionItems.createdAt));
  const handovers = await db
    .select({
      id: prescriptionDispensations.id,
      prescriptionId: prescriptionDispensations.prescriptionId,
      pharmacyId: prescriptionDispensations.pharmacyId,
      pharmacyName: pharmacies.name,
      dispensedBy: users.fullName,
      dispensedAt: prescriptionDispensations.dispensedAt,
      items: prescriptionDispensations.items,
      notes: prescriptionDispensations.notes,
    })
    .from(prescriptionDispensations)
    .innerJoin(pharmacies, eq(pharmacies.id, prescriptionDispensations.pharmacyId))
    .innerJoin(users, eq(users.id, prescriptionDispensations.dispensedBy))
    .where(inArray(prescriptionDispensations.prescriptionId, rows.map((r) => r.id)))
    .orderBy(asc(prescriptionDispensations.dispensedAt));
  return rows.map((r) => {
    const own = items.filter((i) => i.prescriptionId === r.id);
    const names = new Map(own.map((i) => [i.id, i]));
    return {
      ...r,
      status: effectiveStatus(r),
      items: own,
      // Every handover, with the medicine names. Who handed it over and their notes are shown
      // to that pharmacy only (see the Prescription.dispensations resolver).
      handovers: handovers
        .filter((h) => h.prescriptionId === r.id)
        .map((h) => ({
          ...h,
          items: (h.items as Array<{ prescriptionItemId: string; quantity: number }>).map((l) => ({
            prescriptionItemId: l.prescriptionItemId,
            quantity: l.quantity,
            genericName: names.get(l.prescriptionItemId)?.genericName ?? '',
            strength: names.get(l.prescriptionItemId)?.strength ?? null,
          })),
        })),
    };
  });
}

export function loadDocuments(patientId: string, page: Paging) {
  return db
    .select({
      id: files.id,
      originalName: files.originalName,
      mimeType: files.mimeType,
      sizeBytes: files.sizeBytes,
      category: files.category,
      uploadedBy: users.fullName,
      createdAt: files.createdAt,
    })
    .from(files)
    .innerJoin(users, eq(users.id, files.uploadedBy))
    .where(and(eq(files.patientId, patientId), eq(files.category, 'documents')))
    .orderBy(desc(files.createdAt))
    .limit(page.limit)
    .offset(page.offset);
}
