/**
 * E-prescriptions (FR3): a doctor writes one, the patient shows its code at any pharmacy,
 * the pharmacist looks it up and dispenses (in full or in part). Nothing is deleted; a doctor
 * can cancel a prescription that has not started being dispensed.
 */
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Tx } from '../../db/client.js';
import {
  encounters,
  interactionChecks,
  medications,
  patientAllergies,
  patients,
  pharmacies,
  prescriptionDispensations,
  prescriptionItems,
  prescriptions,
  users,
} from '../../db/schema/index.js';
import { AppError, badInput } from '../../graphql/errors.js';
import { readableCategories, requirePatientAccess } from '../authz/policy.js';
import { notify } from '../notifications/index.js';
import { auditRead, effectiveStatus, loadPrescriptions } from '../records/read.js';
import { audit, type Caller } from '../shared/caller.js';
import { conflict, notFound, optionalText, paging as pagingSchema, parseInput, text, uuid } from '../shared/validation.js';
import { newPrescriptionCode, normalizePrescriptionCode, signPrescription, verifyPrescriptionSignature } from './codes.js';

// ── Safety rules (deterministic; the AI check is added in the AI phase) ─────

type Severity = 'none' | 'minor' | 'moderate' | 'major' | 'contraindicated';
const RANK: Record<Severity, number> = { none: 0, minor: 1, moderate: 2, major: 3, contraindicated: 4 };
/** At or above this, the doctor must give a reason to proceed. */
const BLOCKING: Severity = 'major';

export interface Finding {
  type: 'drug_allergy' | 'duplicate_in_prescription' | 'duplicate_therapy';
  severity: Severity;
  medicationId: string;
  medication: string;
  message: string;
}

async function runSafetyRules(tx: Tx, patientId: string, items: Array<{ medicationId: string }>, meds: Map<string, string>) {
  const findings: Finding[] = [];
  const medIds = [...new Set(items.map((i) => i.medicationId))];

  // 1. Drug allergy: a recorded allergy to this medicine (by catalogue id or by name).
  const allergies = await tx
    .select()
    .from(patientAllergies)
    .where(and(eq(patientAllergies.patientId, patientId), eq(patientAllergies.isActive, true)));
  for (const id of medIds) {
    const name = meds.get(id)!;
    const hit = allergies.find((a) => a.medicationId === id || a.allergen.trim().toLowerCase() === name.toLowerCase());
    if (hit) {
      const severe = hit.severity === 'severe' || hit.severity === 'life_threatening';
      findings.push({
        type: 'drug_allergy',
        severity: severe ? 'contraindicated' : 'major',
        medicationId: id,
        medication: name,
        message: `The patient has a recorded ${hit.severity.replace('_', '-')} allergy to ${name}.`,
      });
    }
  }

  // 2. The same medicine twice in this prescription.
  for (const id of medIds) {
    if (items.filter((i) => i.medicationId === id).length > 1) {
      findings.push({ type: 'duplicate_in_prescription', severity: 'moderate', medicationId: id, medication: meds.get(id)!, message: `${meds.get(id)} appears more than once.` });
    }
  }

  // 3. Already on an active (issued or partly dispensed, unexpired) prescription.
  const active = await tx
    .select({ medicationId: prescriptionItems.medicationId })
    .from(prescriptionItems)
    .innerJoin(prescriptions, eq(prescriptions.id, prescriptionItems.prescriptionId))
    .where(
      and(
        eq(prescriptions.patientId, patientId),
        inArray(prescriptions.status, ['issued', 'partially_dispensed']),
        gt(prescriptions.expiresAt, sql`now()`),
        inArray(prescriptionItems.medicationId, medIds),
      ),
    );
  for (const id of new Set(active.map((a) => a.medicationId))) {
    findings.push({ type: 'duplicate_therapy', severity: 'moderate', medicationId: id, medication: meds.get(id)!, message: `The patient already has an active prescription for ${meds.get(id)}.` });
  }

  const highest = findings.reduce<Severity>((h, f) => (RANK[f.severity] > RANK[h] ? f.severity : h), 'none');
  return { findings, highest };
}

// ── Writing ───────────────────────────────────────────────────────────────

const ItemSchema = z.object({
  medicationId: uuid('medication id'),
  dosage: text(100, 'Dosage'),
  frequency: text(100, 'Frequency'),
  route: optionalText(50, 'Route'),
  durationDays: z.number().int().min(1).max(365).nullish(),
  quantity: z.number().int().min(1).max(10_000),
  instructions: optionalText(500, 'Instructions'),
});

const CreateSchema = z.object({
  patientId: uuid('patient id'),
  encounterId: uuid('visit id').nullish(),
  items: z.array(ItemSchema).min(1, 'Add at least one medicine.').max(20),
  notes: optionalText(2000, 'Notes'),
  validDays: z.number().int().min(1).max(90).default(30),
  /** Required to proceed when the safety check finds a major or contraindicated problem. */
  overrideReason: optionalText(1000, 'Override reason'),
});

export async function createPrescription(caller: Caller, raw: unknown) {
  const input = parseInput(CreateSchema, raw);
  const doctorId = caller.actor.doctorId;
  if (!doctorId) throw new AppError('FORBIDDEN', 'Your account has no doctor profile.');
  const basis = await requirePatientAccess(caller.actor, input.patientId, 'prescriptions', 'write');

  const medRows = await db
    .select({ id: medications.id, name: medications.genericName, isActive: medications.isActive })
    .from(medications)
    .where(inArray(medications.id, [...new Set(input.items.map((i) => i.medicationId))]));
  const meds = new Map(medRows.filter((m) => m.isActive).map((m) => [m.id, m.name]));
  input.items.forEach((item, i) => {
    if (!meds.has(item.medicationId)) throw badInput('Unknown or withdrawn medicine.', `items.${i}.medicationId`);
  });

  const result = await db.transaction(async (tx) => {
    const [p] = await tx.select({ userId: patients.userId }).from(patients).where(eq(patients.id, input.patientId));
    if (!p) throw notFound('Patient');
    if (input.encounterId) {
      const [e] = await tx.select({ id: encounters.id }).from(encounters).where(and(eq(encounters.id, input.encounterId), eq(encounters.patientId, input.patientId)));
      if (!e) throw badInput('That visit does not belong to this patient.', 'encounterId');
    }

    const check = await runSafetyRules(tx, input.patientId, input.items, meds);
    const blocking = RANK[check.highest] >= RANK[BLOCKING];
    if (blocking && !input.overrideReason) {
      // Nothing is written; the doctor sees the warnings and may resend with a reason.
      throw new AppError('INTERACTION_WARNING', 'This prescription has a serious safety warning. Review it, then resend with overrideReason to proceed.', {
        highestSeverity: check.highest,
        findings: check.findings,
      });
    }

    const id = randomUUID();
    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + input.validDays * 24 * 3600_000);
    const publicCode = newPrescriptionCode();
    const items = input.items.map((i) => ({ ...i, route: i.route, durationDays: i.durationDays ?? null, instructions: i.instructions }));
    const signature = signPrescription({ id, publicCode, patientId: input.patientId, doctorId, issuedAt, expiresAt, items });

    await tx.insert(prescriptions).values({
      id,
      publicCode,
      patientId: input.patientId,
      doctorId,
      encounterId: input.encounterId ?? null,
      issuedAt,
      expiresAt,
      notes: input.notes,
      signature,
    });
    await tx.insert(prescriptionItems).values(items.map((i) => ({ ...i, prescriptionId: id })));
    await tx.insert(interactionChecks).values({
      patientId: input.patientId,
      prescriptionId: id,
      requestedBy: caller.actor.userId,
      status: check.findings.length ? 'warnings' : 'ok',
      highestSeverity: check.highest,
      engine: 'rules',
      findings: check.findings,
      overrideReason: blocking ? input.overrideReason : null,
      overriddenAt: blocking ? new Date() : null,
    });
    await audit(tx, caller, {
      action: 'create',
      entityType: 'prescription',
      entityId: id,
      patientId: input.patientId,
      details: { section: 'prescriptions', basis, items: items.length, highestSeverity: check.highest },
    });
    if (blocking) {
      await audit(tx, caller, {
        action: 'interaction_override',
        entityType: 'prescription',
        entityId: id,
        patientId: input.patientId,
        details: { highestSeverity: check.highest, findings: check.findings.map((f) => f.type) },
      });
    }
    await notify(tx, p.userId, {
      type: 'prescription',
      title: 'New prescription',
      body: 'Your doctor issued a new prescription. Show its code at any pharmacy.',
      data: { prescriptionId: id },
    });
    return { id, findings: check.findings };
  });
  const [prescription] = await loadPrescriptions({ id: result.id });
  return { prescription: prescription!, warnings: result.findings };
}

export async function cancelPrescription(caller: Caller, raw: unknown) {
  const input = parseInput(z.object({ id: uuid('prescription id'), reason: text(500, 'Reason') }), raw);
  const [rx] = await db.select().from(prescriptions).where(eq(prescriptions.id, input.id));
  if (!rx) throw notFound('Prescription');
  if (rx.doctorId !== caller.actor.doctorId) throw new AppError('FORBIDDEN', 'Only the prescribing doctor can cancel this prescription.');
  const basis = await requirePatientAccess(caller.actor, rx.patientId, 'prescriptions', 'write');
  await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(prescriptions).where(eq(prescriptions.id, rx.id)).for('update');
    const status = effectiveStatus(locked!);
    if (status !== 'issued') throw conflict(`This prescription can't be cancelled: it is ${status.replace('_', ' ')}.`);
    await tx
      .update(prescriptions)
      .set({ status: 'cancelled', cancelledAt: new Date(), cancelReason: input.reason })
      .where(eq(prescriptions.id, rx.id));
    await audit(tx, caller, {
      action: 'update',
      entityType: 'prescription',
      entityId: rx.id,
      patientId: rx.patientId,
      details: { section: 'prescriptions', basis, event: 'cancelled' },
    });
    const [p] = await tx.select({ userId: patients.userId }).from(patients).where(eq(patients.id, rx.patientId));
    await notify(tx, p?.userId, {
      type: 'prescription',
      title: 'Prescription cancelled',
      body: 'Your doctor cancelled a prescription. It can no longer be dispensed.',
      data: { prescriptionId: rx.id },
    });
  });
  return (await loadPrescriptions({ id: rx.id }))[0]!;
}

// ── A doctor's own prescriptions ──────────────────────────────────────────

/**
 * Prescriptions the signed-in doctor wrote, newest first, for patients whose prescriptions
 * they may still read: when a patient stops sharing, their prescriptions leave this list too.
 * Each patient shown is audited as a prescriptions read.
 */
export async function issuedByMe(caller: Caller, raw: unknown) {
  const doctorId = caller.actor.doctorId;
  if (!doctorId) throw new AppError('FORBIDDEN', 'Your account has no doctor profile.');
  const page = parseInput(pagingSchema, raw ?? {});
  const mine = await db.selectDistinct({ patientId: prescriptions.patientId }).from(prescriptions).where(eq(prescriptions.doctorId, doctorId));
  const access = new Map<string, Awaited<ReturnType<typeof readableCategories>>>();
  for (const { patientId } of mine) access.set(patientId, await readableCategories(caller.actor, patientId));
  const patientIds = [...access].filter(([, sections]) => sections.includes('prescriptions')).map(([id]) => id);

  const rows = await loadPrescriptions({ doctorId, patientIds }, page);
  const shown = [...new Set(rows.map((r) => r.patientId))];
  const names = new Map(
    (shown.length ? await db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName }).from(patients).where(inArray(patients.id, shown)) : []).map((p) => [
      p.id,
      `${p.firstName} ${p.lastName}`,
    ]),
  );
  for (const patientId of shown) {
    const basis = await requirePatientAccess(caller.actor, patientId, 'prescriptions', 'read');
    await auditRead(caller, patientId, 'prescriptions', basis, { view: 'issued_by_me' });
  }
  return rows.map((prescription) => ({
    prescription,
    patientName: access.get(prescription.patientId)?.includes('demographics') ? (names.get(prescription.patientId) ?? null) : null,
  }));
}

// ── Pharmacy ──────────────────────────────────────────────────────────────

function requirePharmacy(caller: Caller): string {
  if (!caller.actor.pharmacyId) throw new AppError('FORBIDDEN', 'Your account is not linked to a pharmacy.');
  return caller.actor.pharmacyId;
}

function parseCode(code: string): string {
  const normalized = normalizePrescriptionCode(code);
  if (!normalized) throw badInput('Enter the prescription code, e.g. RX-7K2M-9QXD-4HTW.', 'code');
  return normalized;
}

const ageOn = (dob: string, now = new Date()) => {
  const b = new Date(`${dob}T00:00:00Z`);
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  if (now.getUTCMonth() < b.getUTCMonth() || (now.getUTCMonth() === b.getUTCMonth() && now.getUTCDate() < b.getUTCDate())) age--;
  return age;
};

type DispensedLine = { prescriptionItemId: string; quantity: number };
type ItemName = { genericName: string; strength: string | null };

/** What was handed over each time, with the medicine names (the stored lines hold only item ids). */
function dispensedItems(lines: DispensedLine[], names: Map<string, ItemName>) {
  return lines.map((l) => ({ prescriptionItemId: l.prescriptionItemId, quantity: l.quantity, genericName: names.get(l.prescriptionItemId)?.genericName ?? '', strength: names.get(l.prescriptionItemId)?.strength ?? null }));
}

const dispensationColumns = {
  id: prescriptionDispensations.id,
  prescriptionId: prescriptionDispensations.prescriptionId,
  pharmacyId: prescriptionDispensations.pharmacyId,
  pharmacyName: pharmacies.name,
  dispensedBy: users.fullName,
  dispensedAt: prescriptionDispensations.dispensedAt,
  items: prescriptionDispensations.items,
  notes: prescriptionDispensations.notes,
};

async function pharmacyView(prescriptionId: string, pharmacyId: string) {
  const [rx] = await loadPrescriptions({ id: prescriptionId });
  if (!rx) throw notFound('Prescription');
  const [p] = await db.select().from(patients).where(eq(patients.id, rx.patientId));
  const allergies = await db
    .select()
    .from(patientAllergies)
    .where(and(eq(patientAllergies.patientId, rx.patientId), eq(patientAllergies.isActive, true)));
  // Only allergies to medicines ON this prescription: what the pharmacist needs, nothing more.
  const allergyAlerts = rx.items.flatMap((i) => {
    const a = allergies.find((x) => x.medicationId === i.medicationId || x.allergen.trim().toLowerCase() === i.genericName.toLowerCase());
    return a ? [{ medicationId: i.medicationId, medication: i.genericName, severity: a.severity }] : [];
  });
  const names = new Map(rx.items.map((i) => [i.id, i]));
  const earlier = await db
    .select(dispensationColumns)
    .from(prescriptionDispensations)
    .innerJoin(pharmacies, eq(pharmacies.id, prescriptionDispensations.pharmacyId))
    .innerJoin(users, eq(users.id, prescriptionDispensations.dispensedBy))
    .where(eq(prescriptionDispensations.prescriptionId, rx.id))
    .orderBy(asc(prescriptionDispensations.dispensedAt));
  return {
    prescription: rx,
    patient: { firstName: p!.firstName, lastName: p!.lastName, age: ageOn(p!.dateOfBirth), gender: p!.gender },
    signatureValid: verifyPrescriptionSignature({ ...rx, items: rx.items }, rx.signature),
    allergyAlerts,
    dispensations: earlier.map((d) => ({
      id: d.id,
      dispensedAt: d.dispensedAt,
      pharmacyName: d.pharmacyName,
      byYourPharmacy: d.pharmacyId === pharmacyId,
      // Another pharmacy's staff are not named to you; their pharmacy is.
      dispensedBy: d.pharmacyId === pharmacyId ? d.dispensedBy : null,
      items: dispensedItems(d.items as DispensedLine[], names),
      notes: d.pharmacyId === pharmacyId ? d.notes : null,
    })),
  };
}

/**
 * The patient hands the code to the pharmacist: that is their consent for this one prescription
 * (basis "prescription_code"). Every lookup is audited, including codes that match nothing.
 */
export async function prescriptionByCode(caller: Caller, code: string) {
  const pharmacyId = requirePharmacy(caller);
  const publicCode = parseCode(code);
  const [rx] = await db.select({ id: prescriptions.id, patientId: prescriptions.patientId }).from(prescriptions).where(eq(prescriptions.publicCode, publicCode));
  if (!rx) {
    await audit(db, caller, { action: 'read', entityType: 'prescription_lookup', details: { found: false } });
    throw notFound('Prescription');
  }
  await auditRead(caller, rx.patientId, 'prescriptions', 'prescription_code', { prescriptionId: rx.id });
  return pharmacyView(rx.id, pharmacyId);
}

const DispenseSchema = z.object({
  code: z.string(),
  items: z
    .array(z.object({ prescriptionItemId: uuid('item id'), quantity: z.number().int().min(1) }))
    .min(1, 'Choose what to dispense.')
    .max(20),
  notes: optionalText(1000, 'Notes'),
});

export async function dispensePrescription(caller: Caller, raw: unknown) {
  const input = parseInput(DispenseSchema, raw);
  const pharmacyId = requirePharmacy(caller);
  const publicCode = parseCode(input.code);

  const id = await db.transaction(async (tx) => {
    const [rx] = await tx.select().from(prescriptions).where(eq(prescriptions.publicCode, publicCode)).for('update');
    if (!rx) throw notFound('Prescription');
    const status = effectiveStatus(rx);
    if (status !== 'issued' && status !== 'partially_dispensed') {
      throw conflict(`This prescription can't be dispensed: it is ${status.replace('_', ' ')}.`, { status });
    }
    const items = await tx.select().from(prescriptionItems).where(eq(prescriptionItems.prescriptionId, rx.id)).for('update');
    if (!verifyPrescriptionSignature({ ...rx, items }, rx.signature)) {
      throw conflict('This prescription failed its authenticity check. Do not dispense; contact the prescriber.', { reason: 'SIGNATURE_INVALID' });
    }

    const seen = new Set<string>();
    for (const [i, line] of input.items.entries()) {
      const item = items.find((x) => x.id === line.prescriptionItemId);
      if (!item) throw badInput('That item is not on this prescription.', `items.${i}.prescriptionItemId`);
      if (seen.has(item.id)) throw badInput('Each item can appear only once.', `items.${i}.prescriptionItemId`);
      seen.add(item.id);
      const remaining = item.quantity - item.dispensedQuantity;
      if (line.quantity > remaining) throw badInput(`Only ${remaining} left to dispense for this item.`, `items.${i}.quantity`);
      item.dispensedQuantity += line.quantity;
      await tx.update(prescriptionItems).set({ dispensedQuantity: item.dispensedQuantity }).where(eq(prescriptionItems.id, item.id));
    }
    const complete = items.every((x) => x.dispensedQuantity >= x.quantity);
    await tx.update(prescriptions).set({ status: complete ? 'dispensed' : 'partially_dispensed' }).where(eq(prescriptions.id, rx.id));
    await tx.insert(prescriptionDispensations).values({
      prescriptionId: rx.id,
      pharmacyId,
      dispensedBy: caller.actor.userId,
      items: input.items,
      notes: input.notes,
    });
    await audit(tx, caller, {
      action: 'dispense',
      entityType: 'prescription',
      entityId: rx.id,
      patientId: rx.patientId,
      details: { pharmacyId, items: input.items.length, complete },
    });
    const [p] = await tx.select({ userId: patients.userId }).from(patients).where(eq(patients.id, rx.patientId));
    await notify(tx, p?.userId, {
      type: 'prescription',
      title: complete ? 'Prescription dispensed' : 'Prescription partly dispensed',
      body: complete ? 'Your prescription was fully dispensed.' : 'Part of your prescription was dispensed. The rest can be collected later.',
      data: { prescriptionId: rx.id },
    });
    return rx.id;
  });
  return pharmacyView(id, pharmacyId);
}

/**
 * The pharmacy's dispensing register: what its pharmacists handed over, newest first. It holds
 * only what the pharmacy already saw when the patient presented the code. Viewing it is audited.
 */
export async function pharmacyDispensations(caller: Caller, rawPaging: unknown) {
  const pharmacyId = requirePharmacy(caller);
  const page = parseInput(pagingSchema, rawPaging ?? {});
  const rows = await db
    .select({
      ...dispensationColumns,
      publicCode: prescriptions.publicCode,
      status: prescriptions.status,
      expiresAt: prescriptions.expiresAt,
      firstName: patients.firstName,
      lastName: patients.lastName,
    })
    .from(prescriptionDispensations)
    .innerJoin(pharmacies, eq(pharmacies.id, prescriptionDispensations.pharmacyId))
    .innerJoin(users, eq(users.id, prescriptionDispensations.dispensedBy))
    .innerJoin(prescriptions, eq(prescriptions.id, prescriptionDispensations.prescriptionId))
    .innerJoin(patients, eq(patients.id, prescriptions.patientId))
    .where(eq(prescriptionDispensations.pharmacyId, pharmacyId))
    .orderBy(desc(prescriptionDispensations.dispensedAt))
    .limit(page.limit)
    .offset(page.offset);
  const itemIds = rows.flatMap((r) => (r.items as DispensedLine[]).map((l) => l.prescriptionItemId));
  const names = new Map(
    (itemIds.length
      ? await db
          .select({ id: prescriptionItems.id, genericName: medications.genericName, strength: medications.strength })
          .from(prescriptionItems)
          .innerJoin(medications, eq(medications.id, prescriptionItems.medicationId))
          .where(inArray(prescriptionItems.id, itemIds))
      : []
    ).map((i) => [i.id, i]),
  );
  await audit(db, caller, { action: 'read', entityType: 'dispensing_register', details: { pharmacyId, rows: rows.length, offset: page.offset } });
  return rows.map((r) => ({
    id: r.id,
    dispensedAt: r.dispensedAt,
    dispensedBy: r.dispensedBy,
    publicCode: r.publicCode,
    patientName: `${r.firstName} ${r.lastName}`,
    prescriptionStatus: effectiveStatus(r),
    items: dispensedItems(r.items as DispensedLine[], names),
    notes: r.notes,
  }));
}
