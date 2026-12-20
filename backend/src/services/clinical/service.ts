/**
 * Writing to a patient's record: visits, diagnoses, allergies, chronic conditions and lab work.
 * Every write is checked against the consent policy (write mode, role cap) and audited in the
 * same transaction. Records are never deleted; mistakes are corrected by a status change.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Tx } from '../../db/client.js';
import {
  diagnoses,
  doctorHospitals,
  doctors,
  encounters,
  files,
  labReports,
  labResults,
  medications,
  patientAllergies,
  patientChronicConditions,
  patients,
  users,
} from '../../db/schema/index.js';
import { AppError, badInput } from '../../graphql/errors.js';
import { type AccessBasis, type RecordCategory, readableCategories, requirePatientAccess } from '../authz/policy.js';
import { notify } from '../notifications/index.js';
import * as read from '../records/read.js';
import { audit, type Caller } from '../shared/caller.js';
import { conflict, dateTime, isoDate, notFound, optionalText, parseInput, text, uuid } from '../shared/validation.js';

/** Access check + patient lookup + transaction, shared by every write. */
async function writeTo<T>(
  caller: Caller,
  patientId: string,
  section: RecordCategory,
  work: (tx: Tx, ctx: { basis: AccessBasis; patientUserId: string | null }) => Promise<T>,
): Promise<T> {
  const basis = await requirePatientAccess(caller.actor, patientId, section, 'write');
  return db.transaction(async (tx) => {
    const [p] = await tx.select({ userId: patients.userId }).from(patients).where(eq(patients.id, patientId));
    if (!p) throw notFound('Patient');
    return work(tx, { basis, patientUserId: p.userId });
  });
}

function requireDoctor(caller: Caller): string {
  if (!caller.actor.doctorId) throw new AppError('FORBIDDEN', 'Your account has no doctor profile.');
  return caller.actor.doctorId;
}

async function checkEncounter(tx: Tx, encounterId: string | null | undefined, patientId: string) {
  if (!encounterId) return null;
  const [e] = await tx.select({ id: encounters.id }).from(encounters).where(and(eq(encounters.id, encounterId), eq(encounters.patientId, patientId)));
  if (!e) throw badInput('That visit does not belong to this patient.', 'encounterId');
  return e.id;
}

const notInFuture = (label: string) => dateTime(label).refine((d) => d.getTime() <= Date.now() + 5 * 60_000, `${label} cannot be in the future.`);

// ── Encounters ────────────────────────────────────────────────────────────

const EncounterSchema = z.object({
  patientId: uuid('patient id'),
  type: z.enum(['outpatient', 'inpatient', 'emergency', 'telemedicine', 'follow_up']),
  occurredAt: notInFuture('Visit time').nullish(),
  chiefComplaint: optionalText(500, 'Chief complaint'),
  notes: optionalText(10_000, 'Notes'),
  externalRef: optionalText(100, 'Hospital record number'),
  /** Doctors at several hospitals: where the visit happened. */
  hospitalId: uuid('hospital id').nullish(),
  /** Hospital staff: the attending doctor, who must work at their hospital. */
  doctorId: uuid('doctor id').nullish(),
});

export async function createEncounter(caller: Caller, raw: unknown) {
  const input = parseInput(EncounterSchema, raw);
  const { actor } = caller;
  let doctorId: string | null = null;
  let hospitalId: string | null = null;
  if (actor.role === 'doctor') {
    doctorId = requireDoctor(caller);
    if (input.hospitalId) {
      if (!actor.hospitalIds.includes(input.hospitalId)) throw new AppError('FORBIDDEN', 'You do not work at that hospital.', { field: 'hospitalId' });
      hospitalId = input.hospitalId;
    }
  } else if (actor.role === 'hospital_staff') {
    hospitalId = actor.hospitalIds[0] ?? null;
    if (!hospitalId) throw new AppError('FORBIDDEN', 'Your account is not linked to a hospital.');
    if (input.doctorId) {
      const [link] = await db
        .select({ id: doctorHospitals.doctorId })
        .from(doctorHospitals)
        .where(and(eq(doctorHospitals.doctorId, input.doctorId), eq(doctorHospitals.hospitalId, hospitalId)));
      if (!link) throw badInput('That doctor does not work at your hospital.', 'doctorId');
      doctorId = input.doctorId;
    }
  }

  const id = await writeTo(caller, input.patientId, 'encounters', async (tx, { basis }) => {
    const [e] = await tx
      .insert(encounters)
      .values({
        patientId: input.patientId,
        doctorId,
        hospitalId,
        type: input.type,
        occurredAt: input.occurredAt ?? new Date(),
        chiefComplaint: input.chiefComplaint,
        notes: input.notes,
        externalRef: input.externalRef,
        createdBy: actor.userId,
      })
      .returning({ id: encounters.id });
    await audit(tx, caller, {
      action: 'create',
      entityType: 'encounter',
      entityId: e!.id,
      patientId: input.patientId,
      details: { section: 'encounters', basis, type: input.type },
    });
    return e!.id;
  });
  return read.loadEncounterById(id);
}

// ── Diagnoses ─────────────────────────────────────────────────────────────

const DIAGNOSIS_STATUS = ['provisional', 'confirmed', 'resolved', 'ruled_out'] as const;
const ICD10 = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]\d{2}(\.\w{1,4})?$/, 'Enter an ICD-10 code such as J45 or E11.9.')
  .nullish()
  .transform((v) => v ?? null);

const DiagnosisSchema = z.object({
  patientId: uuid('patient id'),
  encounterId: uuid('visit id').nullish(),
  icd10Code: ICD10,
  description: text(500, 'Description'),
  status: z.enum(DIAGNOSIS_STATUS).default('provisional'),
  diagnosedAt: notInFuture('Diagnosis time').nullish(),
  notes: optionalText(10_000, 'Notes'),
});

export async function addDiagnosis(caller: Caller, raw: unknown) {
  const input = parseInput(DiagnosisSchema, raw);
  const doctorId = requireDoctor(caller);
  const id = await writeTo(caller, input.patientId, 'diagnoses', async (tx, { basis }) => {
    const encounterId = await checkEncounter(tx, input.encounterId, input.patientId);
    const [d] = await tx
      .insert(diagnoses)
      .values({
        patientId: input.patientId,
        encounterId,
        doctorId,
        icd10Code: input.icd10Code,
        description: input.description,
        status: input.status,
        diagnosedAt: input.diagnosedAt ?? new Date(),
        notes: input.notes,
      })
      .returning({ id: diagnoses.id });
    await audit(tx, caller, {
      action: 'create',
      entityType: 'diagnosis',
      entityId: d!.id,
      patientId: input.patientId,
      details: { section: 'diagnoses', basis, status: input.status, icd10Code: input.icd10Code },
    });
    return d!.id;
  });
  return read.loadDiagnosisById(id);
}

/** Only the diagnosing doctor can change the status (e.g. provisional → confirmed, or ruled out). */
export async function updateDiagnosisStatus(caller: Caller, raw: unknown) {
  const input = parseInput(z.object({ id: uuid('diagnosis id'), status: z.enum(DIAGNOSIS_STATUS), notes: optionalText(10_000, 'Notes').optional() }), raw);
  const doctorId = requireDoctor(caller);
  const [current] = await db.select().from(diagnoses).where(eq(diagnoses.id, input.id));
  if (!current) throw notFound('Diagnosis');
  if (current.doctorId !== doctorId) throw new AppError('FORBIDDEN', 'Only the doctor who made this diagnosis can change it.');
  await writeTo(caller, current.patientId, 'diagnoses', async (tx, { basis }) => {
    await tx
      .update(diagnoses)
      .set({ status: input.status, ...(input.notes !== undefined ? { notes: input.notes } : {}) })
      .where(eq(diagnoses.id, input.id));
    await audit(tx, caller, {
      action: 'update',
      entityType: 'diagnosis',
      entityId: input.id,
      patientId: current.patientId,
      details: { section: 'diagnoses', basis, from: current.status, to: input.status },
    });
  });
  return read.loadDiagnosisById(input.id);
}

// ── Allergies and chronic conditions ──────────────────────────────────────

const AllergySchema = z.object({
  patientId: uuid('patient id'),
  allergen: optionalText(200, 'Allergen'),
  /** For drug allergies: the catalogue medicine, so prescriptions are checked against it. */
  medicationId: uuid('medication id').nullish(),
  reaction: optionalText(500, 'Reaction'),
  severity: z.enum(['mild', 'moderate', 'severe', 'life_threatening']),
});

export async function recordAllergy(caller: Caller, raw: unknown) {
  const input = parseInput(AllergySchema, raw);
  let allergen = input.allergen;
  if (input.medicationId) {
    const [m] = await db.select({ name: medications.genericName }).from(medications).where(eq(medications.id, input.medicationId));
    if (!m) throw notFound('Medication');
    allergen ??= m.name;
  }
  if (!allergen) throw badInput('Name the allergen or choose a medicine.', 'allergen');
  const id = await writeTo(caller, input.patientId, 'allergies', async (tx, { basis }) => {
    const [a] = await tx
      .insert(patientAllergies)
      .values({
        patientId: input.patientId,
        allergen,
        medicationId: input.medicationId ?? null,
        reaction: input.reaction,
        severity: input.severity,
        recordedBy: caller.actor.userId,
      })
      .returning({ id: patientAllergies.id });
    await audit(tx, caller, {
      action: 'create',
      entityType: 'allergy',
      entityId: a!.id,
      patientId: input.patientId,
      details: { section: 'allergies', basis, severity: input.severity },
    });
    return a!.id;
  });
  return read.loadAllergyById(id);
}

const ConditionSchema = z.object({
  patientId: uuid('patient id'),
  conditionName: text(200, 'Condition'),
  icd10Code: ICD10,
  diagnosedOn: isoDate('Diagnosed on').nullish(),
  notes: optionalText(5000, 'Notes'),
});

export async function addChronicCondition(caller: Caller, raw: unknown) {
  const input = parseInput(ConditionSchema, raw);
  return writeTo(caller, input.patientId, 'chronic_conditions', async (tx, { basis }) => {
    const [c] = await tx
      .insert(patientChronicConditions)
      .values({ ...input, diagnosedOn: input.diagnosedOn ?? null, recordedBy: caller.actor.userId })
      .returning();
    await audit(tx, caller, {
      action: 'create',
      entityType: 'chronic_condition',
      entityId: c!.id,
      patientId: input.patientId,
      details: { section: 'chronic_conditions', basis, icd10Code: input.icd10Code },
    });
    return c!;
  });
}

// ── Labs ──────────────────────────────────────────────────────────────────

export async function orderLab(caller: Caller, raw: unknown) {
  const input = parseInput(
    z.object({
      patientId: uuid('patient id'),
      testName: text(200, 'Test name'),
      encounterId: uuid('visit id').nullish(),
      hospitalId: uuid('hospital id').nullish(),
    }),
    raw,
  );
  const doctorId = requireDoctor(caller);
  if (input.hospitalId && !caller.actor.hospitalIds.includes(input.hospitalId)) {
    throw new AppError('FORBIDDEN', 'You do not work at that hospital.', { field: 'hospitalId' });
  }
  const id = await writeTo(caller, input.patientId, 'labs', async (tx, { basis }) => {
    const encounterId = await checkEncounter(tx, input.encounterId, input.patientId);
    const [r] = await tx
      .insert(labReports)
      .values({ patientId: input.patientId, encounterId, orderedByDoctorId: doctorId, hospitalId: input.hospitalId ?? null, testName: input.testName })
      .returning({ id: labReports.id });
    await audit(tx, caller, {
      action: 'create',
      entityType: 'lab_report',
      entityId: r!.id,
      patientId: input.patientId,
      details: { section: 'labs', basis, event: 'lab_ordered' },
    });
    return r!.id;
  });
  return read.loadLabReportById(id);
}

const ResultSchema = z.object({
  analyte: text(100, 'Analyte'),
  value: text(100, 'Value'),
  unit: optionalText(30, 'Unit'),
  referenceRange: optionalText(100, 'Reference range'),
  flag: z.enum(['normal', 'low', 'high', 'critical_low', 'critical_high', 'abnormal']).nullish(),
});

const LabResultsSchema = z.object({
  patientId: uuid('patient id'),
  /** Completes an existing order. Omit to file a report that was not ordered here. */
  labReportId: uuid('lab report id').nullish(),
  testName: optionalText(200, 'Test name'),
  encounterId: uuid('visit id').nullish(),
  summary: optionalText(5000, 'Summary'),
  /** A PDF or image uploaded first with category "labs". */
  fileId: uuid('file id').nullish(),
  results: z.array(ResultSchema).max(200).default([]),
});

const numeric = (v: string) => (/^-?\d+(\.\d+)?$/.test(v.trim()) ? v.trim() : null);

/** Records results: completes an ordered test, or files a new completed report. Notifies the patient. */
export async function recordLabResults(caller: Caller, raw: unknown) {
  const input = parseInput(LabResultsSchema, raw);
  if (input.results.length === 0 && !input.fileId && !input.summary) {
    throw badInput('Add results, a summary or a file.', 'results');
  }
  const { actor } = caller;
  const id = await writeTo(caller, input.patientId, 'labs', async (tx, { basis, patientUserId }) => {
    if (input.fileId) {
      const [f] = await tx.select().from(files).where(eq(files.id, input.fileId));
      if (!f || f.patientId !== input.patientId || f.category !== 'labs') {
        throw badInput('Upload the file for this patient with category "labs" first.', 'fileId');
      }
    }
    let reportId: string;
    if (input.labReportId) {
      const [r] = await tx.select().from(labReports).where(eq(labReports.id, input.labReportId)).for('update');
      if (!r || r.patientId !== input.patientId) throw notFound('Lab order');
      if (r.status === 'completed' || r.status === 'cancelled') throw conflict(`This lab order is already ${r.status}.`);
      if (actor.role === 'hospital_staff' && r.hospitalId && !actor.hospitalIds.includes(r.hospitalId)) {
        throw new AppError('FORBIDDEN', 'This test was ordered at another hospital.');
      }
      await tx
        .update(labReports)
        .set({ status: 'completed', resultedAt: new Date(), summary: input.summary, fileId: input.fileId ?? r.fileId })
        .where(eq(labReports.id, r.id));
      reportId = r.id;
    } else {
      if (!input.testName) throw badInput('Test name is required.', 'testName');
      const encounterId = await checkEncounter(tx, input.encounterId, input.patientId);
      const [r] = await tx
        .insert(labReports)
        .values({
          patientId: input.patientId,
          encounterId,
          testName: input.testName,
          status: 'completed',
          resultedAt: new Date(),
          summary: input.summary,
          fileId: input.fileId ?? null,
          hospitalId: actor.role === 'hospital_staff' ? (actor.hospitalIds[0] ?? null) : null,
          orderedByDoctorId: actor.doctorId,
        })
        .returning({ id: labReports.id });
      reportId = r!.id;
    }
    if (input.results.length) {
      await tx.insert(labResults).values(
        input.results.map((x) => ({
          labReportId: reportId,
          analyte: x.analyte,
          value: x.value,
          numericValue: numeric(x.value),
          unit: x.unit,
          referenceRange: x.referenceRange,
          flag: x.flag ?? null,
        })),
      );
    }
    await audit(tx, caller, {
      action: input.labReportId ? 'update' : 'create',
      entityType: 'lab_report',
      entityId: reportId,
      patientId: input.patientId,
      details: { section: 'labs', basis, event: 'lab_resulted', results: input.results.length, withFile: Boolean(input.fileId) },
    });
    await notify(tx, patientUserId, {
      type: 'lab_result',
      title: 'New lab results',
      body: 'New lab results were added to your record.',
      data: { labReportId: reportId },
    });
    return reportId;
  });
  return read.loadLabReportById(id);
}

/**
 * The lab's queue: tests ordered at the caller's hospitals and not yet resulted, for patients whose
 * lab results the caller may read now. Each patient shown is audited as a labs read.
 */
export async function hospitalLabOrders(caller: Caller) {
  const { actor } = caller;
  if (actor.hospitalIds.length === 0) throw new AppError('FORBIDDEN', 'Your account is not linked to a hospital.');
  const orders = await read.loadOpenLabOrders(actor.hospitalIds);
  const access = new Map<string, RecordCategory[]>(
    await Promise.all([...new Set(orders.map((o) => o.patientId))].map(async (patientId) => [patientId, await readableCategories(actor, patientId)] as const)),
  );
  const shown = orders.filter((o) => access.get(o.patientId)?.includes('labs'));
  const patientIds = [...new Set(shown.map((o) => o.patientId))];
  const doctorIds = [...new Set(shown.map((o) => o.orderedByDoctorId).filter((id): id is string => Boolean(id)))];
  const names = new Map(
    (patientIds.length ? await db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName }).from(patients).where(inArray(patients.id, patientIds)) : []).map(
      (p) => [p.id, `${p.firstName} ${p.lastName}`],
    ),
  );
  const doctorNames = new Map(
    (doctorIds.length ? await db.select({ id: doctors.id, name: users.fullName }).from(doctors).innerJoin(users, eq(users.id, doctors.userId)).where(inArray(doctors.id, doctorIds)) : []).map(
      (d) => [d.id, d.name],
    ),
  );
  // In parallel: the audit entries then share one group commit (see services/audit).
  await Promise.all(
    patientIds.map(async (patientId) => {
      const basis = await requirePatientAccess(actor, patientId, 'labs', 'read');
      await read.auditRead(caller, patientId, 'labs', basis, { view: 'lab_queue' });
    }),
  );
  return shown.map((labReport) => ({
    labReport,
    patientName: access.get(labReport.patientId)?.includes('demographics') ? (names.get(labReport.patientId) ?? null) : null,
    orderedBy: labReport.orderedByDoctorId ? (doctorNames.get(labReport.orderedByDoctorId) ?? null) : null,
  }));
}
