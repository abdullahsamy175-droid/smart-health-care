/**
 * Patients deciding who may see which parts of their record (consent), and doctors' emergency
 * access without consent (break-glass). Both are audited; break-glass also notifies the patient.
 */
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { breakGlassAccesses, consents, doctors, hospitals, patients, pharmacies, users } from '../../db/schema/index.js';
import { AppError, badInput } from '../../graphql/errors.js';
import { RECORD_CATEGORIES, type RecordCategory } from '../authz/policy.js';
import { notify } from '../notifications/index.js';
import { audit, type Caller } from '../shared/caller.js';
import { conflict, dateTime, notFound, parseInput, text, uuid } from '../shared/validation.js';

const recordCategory = z.enum(RECORD_CATEGORIES as [RecordCategory, ...RecordCategory[]]);
export const BREAK_GLASS_DEFAULT_MINUTES = 60;
export const BREAK_GLASS_MAX_MINUTES = 240;

function ownPatientId(caller: Caller): string {
  if (!caller.actor.patientId) throw notFound('Your patient record');
  return caller.actor.patientId;
}

// ── Consents ──────────────────────────────────────────────────────────────

const GrantSchema = z.object({
  granteeType: z.enum(['doctor', 'hospital', 'pharmacy']),
  granteeId: uuid('grantee id'),
  scopes: z.array(recordCategory).min(1, 'Choose at least one part of your record.').max(8),
  expiresAt: dateTime('Expiry').nullish(),
});

/** Checks the grantee exists and is active; returns its display name and, for a doctor, their user id. */
async function resolveGrantee(type: 'doctor' | 'hospital' | 'pharmacy', id: string) {
  if (type === 'doctor') {
    const [d] = await db
      .select({ name: users.fullName, userId: users.id, status: users.status })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(eq(doctors.id, id));
    if (!d || d.status !== 'active') throw notFound('Doctor');
    return { name: d.name, userId: d.userId };
  }
  const table = type === 'hospital' ? hospitals : pharmacies;
  const [o] = await db.select({ name: table.name, isActive: table.isActive }).from(table).where(eq(table.id, id));
  if (!o || !o.isActive) throw notFound(type === 'hospital' ? 'Hospital' : 'Pharmacy');
  return { name: o.name, userId: null };
}

export async function grantConsent(caller: Caller, raw: unknown) {
  const patientId = ownPatientId(caller);
  const input = parseInput(GrantSchema, raw);
  if (input.expiresAt && input.expiresAt.getTime() <= Date.now()) throw badInput('Expiry must be in the future.', 'expiresAt');
  const grantee = await resolveGrantee(input.granteeType, input.granteeId);
  const scopes = RECORD_CATEGORIES.filter((c) => input.scopes.includes(c));

  const id = await db.transaction(async (tx) => {
    const [c] = await tx
      .insert(consents)
      .values({
        patientId,
        granteeType: input.granteeType,
        granteeDoctorId: input.granteeType === 'doctor' ? input.granteeId : null,
        granteeHospitalId: input.granteeType === 'hospital' ? input.granteeId : null,
        granteePharmacyId: input.granteeType === 'pharmacy' ? input.granteeId : null,
        scopes,
        expiresAt: input.expiresAt ?? null,
        createdBy: caller.actor.userId,
      })
      .returning({ id: consents.id });
    await audit(tx, caller, {
      action: 'consent_granted',
      entityType: 'consent',
      entityId: c!.id,
      patientId,
      details: { granteeType: input.granteeType, granteeId: input.granteeId, scopes, expiresAt: input.expiresAt ?? null },
    });
    await notify(tx, grantee.userId, {
      type: 'consent',
      title: 'A patient shared their record with you',
      body: `You can now see: ${scopes.join(', ').replaceAll('_', ' ')}.`,
      data: { consentId: c!.id },
    });
    return c!.id;
  });
  return (await listConsents(patientId, { includeInactive: true })).find((c) => c.id === id)!;
}

export async function revokeConsent(caller: Caller, consentId: string) {
  const patientId = ownPatientId(caller);
  const id = parseInput(uuid('consent id'), consentId);
  await db.transaction(async (tx) => {
    const [c] = await tx.select().from(consents).where(and(eq(consents.id, id), eq(consents.patientId, patientId))).for('update');
    if (!c) throw notFound('Consent'); // also for someone else's consent: don't reveal it exists
    if (c.status === 'revoked' || c.revokedAt) throw conflict('This consent is already revoked.');
    await tx.update(consents).set({ status: 'revoked', revokedAt: new Date() }).where(eq(consents.id, id));
    await audit(tx, caller, {
      action: 'consent_revoked',
      entityType: 'consent',
      entityId: id,
      patientId,
      details: { granteeType: c.granteeType },
    });
  });
  return (await listConsents(patientId, { includeInactive: true })).find((c) => c.id === id)!;
}

/** A patient's consents with the grantee's name; expired ones show status `expired`. */
export async function listConsents(patientId: string, opts: { includeInactive: boolean }) {
  const rows = await db
    .select({
      consent: consents,
      doctorName: users.fullName,
      hospitalName: hospitals.name,
      pharmacyName: pharmacies.name,
      patientUserId: patients.userId,
    })
    .from(consents)
    .innerJoin(patients, eq(patients.id, consents.patientId))
    .leftJoin(doctors, eq(doctors.id, consents.granteeDoctorId))
    .leftJoin(users, eq(users.id, doctors.userId))
    .leftJoin(hospitals, eq(hospitals.id, consents.granteeHospitalId))
    .leftJoin(pharmacies, eq(pharmacies.id, consents.granteePharmacyId))
    .where(eq(consents.patientId, patientId))
    .orderBy(desc(consents.grantedAt));
  const now = Date.now();
  return rows
    .map(({ consent: c, doctorName, hospitalName, pharmacyName, patientUserId }) => ({
      id: c.id,
      granteeType: c.granteeType,
      granteeId: c.granteeDoctorId ?? c.granteeHospitalId ?? c.granteePharmacyId!,
      granteeName: doctorName ?? hospitalName ?? pharmacyName ?? '',
      scopes: c.scopes,
      status: c.revokedAt || c.status === 'revoked' ? 'revoked' : c.expiresAt && c.expiresAt.getTime() <= now ? 'expired' : c.status,
      grantedAt: c.grantedAt,
      expiresAt: c.expiresAt,
      revokedAt: c.revokedAt,
      /** False when a provider recorded the patient's in-person consent at registration. */
      grantedByPatient: c.createdBy === patientUserId,
    }))
    .filter((c) => opts.includeInactive || c.status === 'active');
}

// ── Break-glass ───────────────────────────────────────────────────────────

const BreakGlassSchema = z.object({
  patientId: uuid('patient id'),
  reason: text(1000, 'Reason').refine((r) => r.length >= 10, 'Describe the emergency (at least 10 characters).'),
  durationMinutes: z.number().int().min(5).max(BREAK_GLASS_MAX_MINUTES).default(BREAK_GLASS_DEFAULT_MINUTES),
});

/**
 * Emergency access to a patient's full record (within the doctor's role cap) without consent.
 * Time-limited, reason required, audited, the patient is notified, and an admin reviews it.
 */
export async function invokeBreakGlass(caller: Caller, raw: unknown) {
  const input = parseInput(BreakGlassSchema, raw);
  if (caller.actor.role !== 'doctor' || !caller.actor.doctorId) {
    throw new AppError('FORBIDDEN', 'Only doctors can use emergency access.');
  }
  return db.transaction(async (tx) => {
    const [p] = await tx.select({ id: patients.id, userId: patients.userId }).from(patients).where(eq(patients.id, input.patientId));
    if (!p) throw notFound('Patient');
    const expiresAt = new Date(Date.now() + input.durationMinutes * 60_000);
    const [row] = await tx
      .insert(breakGlassAccesses)
      .values({ patientId: p.id, userId: caller.actor.userId, reason: input.reason, expiresAt })
      .returning();
    await audit(tx, caller, {
      action: 'break_glass',
      entityType: 'break_glass_access',
      entityId: row!.id,
      patientId: p.id,
      details: { durationMinutes: input.durationMinutes },
    });
    await notify(tx, p.userId, {
      type: 'security',
      title: 'Emergency access to your record',
      body: 'A doctor opened your record in an emergency without your consent. This is logged and reviewed by an administrator.',
      data: { breakGlassId: row!.id },
    });
    return row!;
  });
}
