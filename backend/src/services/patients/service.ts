/**
 * Finding patients, registering them at a hospital or clinic, and keeping their details current.
 */
import { and, eq, gt, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { consents, patients } from '../../db/schema/index.js';
import { AppError } from '../../graphql/errors.js';
import { nationalIdCrypto } from '../crypto/index.js';
import { InvalidNationalIdError, normalizeNationalId, parseNationalId } from '../crypto/nationalId.js';
import {
  CLOCK_SLACK_MS,
  READ_CAP,
  RECORD_CATEGORIES,
  type RecordCategory,
  readableCategories,
  requirePatientAccess,
} from '../authz/policy.js';
import { toDemographics } from '../records/read.js';
import { audit, type Caller } from '../shared/caller.js';
import { badInput } from '../../graphql/errors.js';
import { conflict, dateTime, isUniqueViolation, notFound, optionalText, parseInput, phone, text, uuid } from '../shared/validation.js';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'] as const;
const recordCategory = z.enum(RECORD_CATEGORIES as [RecordCategory, ...RecordCategory[]]);

function parseNid(raw: string) {
  try {
    const nid = normalizeNationalId(raw);
    return { nid, info: parseNationalId(nid) };
  } catch (err) {
    if (err instanceof InvalidNationalIdError) throw badInput('Enter a valid 14-digit National ID.', 'nationalId');
    throw err;
  }
}

// ── Search ────────────────────────────────────────────────────────────────

/**
 * Exact lookup by National ID (never partial). Tells the caller whether the patient exists and
 * what they may see; the name is returned only if demographics are readable. Every search is audited.
 */
export async function findPatientByNationalId(caller: Caller, nationalId: string) {
  const { nid } = parseNid(nationalId);
  const [p] = await db.select().from(patients).where(eq(patients.nationalIdHash, nationalIdCrypto.blindIndex(nid)));
  await audit(db, caller, {
    action: 'read',
    entityType: 'patient_search',
    entityId: p?.id ?? null,
    patientId: p?.id ?? null,
    details: { found: Boolean(p) },
  });
  if (!p) return { found: false, patientId: null, hasAccount: null, accessibleSections: [], demographics: null };
  const sections = await readableCategories(caller.actor, p.id);
  return {
    found: true,
    patientId: p.id,
    hasAccount: p.userId !== null,
    accessibleSections: sections,
    demographics: sections.includes('demographics') ? toDemographics(p) : null,
  };
}

// ── Intake ────────────────────────────────────────────────────────────────

const IntakeSchema = z.object({
  nationalId: z.string().min(1, 'National ID is required.'),
  firstName: text(100, 'First name'),
  lastName: text(100, 'Last name'),
  phone,
  bloodType: z.enum(BLOOD_TYPES).nullish(),
  governorate: optionalText(100, 'Governorate'),
  address: optionalText(300, 'Address'),
  emergencyContactName: optionalText(200, 'Emergency contact name'),
  emergencyContactPhone: phone,
  emergencyContactRelation: optionalText(50, 'Relation'),
  /** The patient agreed (on paper or in person) that this provider may keep and see their record. */
  consentAttested: z.boolean(),
  consentScopes: z.array(recordCategory).min(1).max(8).nullish(),
  consentExpiresAt: dateTime('Consent expiry').nullish(),
  /** Doctors at several hospitals: which hospital the consent is for. Omit for a consent to the doctor alone. */
  hospitalId: uuid('hospital id').nullish(),
});

/**
 * A hospital or doctor registers a patient who has no account yet (FR2.2). The patient's
 * in-person consent is recorded as a consent row created by the provider, so it appears in the
 * patient's consent list once they sign up, and they can revoke it like any other.
 */
export async function registerPatientAtIntake(caller: Caller, raw: unknown) {
  const input = parseInput(IntakeSchema, raw);
  if (!input.consentAttested) {
    throw badInput('Record that the patient agreed to registration before continuing.', 'consentAttested');
  }
  const { nid, info } = parseNid(input.nationalId);
  const { actor } = caller;

  // Who receives the intake consent.
  let grantee: { granteeType: 'hospital'; granteeHospitalId: string } | { granteeType: 'doctor'; granteeDoctorId: string };
  if (actor.role === 'hospital_staff') {
    const hospitalId = actor.hospitalIds[0];
    if (!hospitalId) throw new AppError('FORBIDDEN', 'Your account is not linked to a hospital.');
    grantee = { granteeType: 'hospital', granteeHospitalId: hospitalId };
  } else if (actor.role === 'doctor' && actor.doctorId) {
    if (input.hospitalId) {
      if (!actor.hospitalIds.includes(input.hospitalId)) {
        throw new AppError('FORBIDDEN', 'You can only register patients for a hospital you work at.', { field: 'hospitalId' });
      }
      grantee = { granteeType: 'hospital', granteeHospitalId: input.hospitalId };
    } else {
      grantee = { granteeType: 'doctor', granteeDoctorId: actor.doctorId };
    }
  } else {
    throw new AppError('FORBIDDEN', 'Only doctors and hospital staff can register patients.');
  }
  const roleCap = READ_CAP[actor.role as 'doctor' | 'hospital_staff'];
  const scopes = [...new Set(input.consentScopes ?? [...roleCap])];
  const expiresAt = input.consentExpiresAt ?? new Date(Date.now() + 365 * 24 * 3600_000);
  if (expiresAt.getTime() <= Date.now()) throw badInput('Consent expiry must be in the future.', 'consentExpiresAt');

  const protectedNid = nationalIdCrypto.protect(nid);
  try {
    return await db.transaction(async (tx) => {
      const [p] = await tx
        .insert(patients)
        .values({
          ...protectedNid,
          firstName: input.firstName,
          lastName: input.lastName,
          dateOfBirth: info.birthDate,
          gender: info.gender,
          bloodType: input.bloodType ?? 'unknown',
          phone: input.phone,
          governorate: input.governorate,
          address: input.address,
          emergencyContactName: input.emergencyContactName,
          emergencyContactPhone: input.emergencyContactPhone,
          emergencyContactRelation: input.emergencyContactRelation,
        })
        .returning();
      const [c] = await tx
        .insert(consents)
        .values({ patientId: p!.id, ...grantee, scopes, expiresAt, createdBy: actor.userId })
        .returning({ id: consents.id });
      await audit(tx, caller, {
        action: 'create',
        entityType: 'patient',
        entityId: p!.id,
        patientId: p!.id,
        details: { event: 'patient_registered_at_intake' },
      });
      await audit(tx, caller, {
        action: 'consent_granted',
        entityType: 'consent',
        entityId: c!.id,
        patientId: p!.id,
        details: { granteeType: grantee.granteeType, scopes, attestedByProvider: true },
      });
      return toDemographics(p!);
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw conflict('A patient with this National ID is already registered. Search for them and ask for access.');
    }
    throw err;
  }
}

// ── Updating details ──────────────────────────────────────────────────────

const ContactSchema = z.object({
  phone: phone.optional(),
  governorate: optionalText(100, 'Governorate').optional(),
  address: optionalText(300, 'Address').optional(),
  emergencyContactName: optionalText(200, 'Emergency contact name').optional(),
  emergencyContactPhone: phone.optional(),
  emergencyContactRelation: optionalText(50, 'Relation').optional(),
});

/** Only fields present in the input change; null clears a field. */
const presentOnly = (raw: unknown, parsed: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(parsed).filter(([k]) => raw !== null && typeof raw === 'object' && k in raw));

async function updateDemographics(caller: Caller, patientId: string, changes: Record<string, unknown>) {
  if (Object.keys(changes).length === 0) throw badInput('Nothing to update.');
  const basis = await requirePatientAccess(caller.actor, patientId, 'demographics', 'write');
  return db.transaction(async (tx) => {
    const [p] = await tx.update(patients).set(changes).where(eq(patients.id, patientId)).returning();
    if (!p) throw notFound('Patient');
    await audit(tx, caller, {
      action: 'update',
      entityType: 'patient',
      entityId: patientId,
      patientId,
      details: { section: 'demographics', basis, fields: Object.keys(changes).sort() },
    });
    return toDemographics(p);
  });
}

/** A patient's own contact details and emergency contact. Clinical fields come from clinicians. */
export async function updateMyProfile(caller: Caller, raw: unknown) {
  const patientId = caller.actor.patientId;
  if (!patientId) throw notFound('Your patient record');
  return updateDemographics(caller, patientId, presentOnly(raw, parseInput(ContactSchema, raw)));
}

/** Hospital staff updating a patient's details (needs demographics consent). */
export async function updatePatientDemographics(caller: Caller, patientId: string, raw: unknown) {
  const schema = ContactSchema.extend({ bloodType: z.enum(BLOOD_TYPES).optional() });
  return updateDemographics(caller, parseInput(uuid('patient id'), patientId), presentOnly(raw, parseInput(schema, raw)));
}

// ── Patients shared with me ───────────────────────────────────────────────

/** Patients whose active consent covers this doctor, their hospitals, or this pharmacy. */
export async function sharedWithMe(caller: Caller) {
  const { actor } = caller;
  const grantee: SQL[] = [];
  if (actor.doctorId) grantee.push(eq(consents.granteeDoctorId, actor.doctorId));
  if (actor.hospitalIds.length) grantee.push(inArray(consents.granteeHospitalId, actor.hospitalIds));
  if (actor.pharmacyId) grantee.push(eq(consents.granteePharmacyId, actor.pharmacyId));
  if (grantee.length === 0 || actor.role === 'patient' || actor.role === 'admin') return [];
  const cap = READ_CAP[actor.role];
  const now = new Date();
  const rows = await db
    .select({ consent: consents, patient: patients })
    .from(consents)
    .innerJoin(patients, eq(patients.id, consents.patientId))
    .where(
      and(
        eq(consents.status, 'active'),
        isNull(consents.revokedAt),
        lte(consents.grantedAt, new Date(now.getTime() + CLOCK_SLACK_MS)),
        or(isNull(consents.expiresAt), gt(consents.expiresAt, now)),
        or(...grantee),
      ),
    );
  const byPatient = new Map<string, { patient: (typeof rows)[number]['patient']; scopes: Set<RecordCategory>; expiresAt: Date | null }>();
  for (const { consent, patient } of rows) {
    const entry = byPatient.get(patient.id) ?? { patient, scopes: new Set<RecordCategory>(), expiresAt: consent.expiresAt };
    for (const s of consent.scopes) if (cap.has(s)) entry.scopes.add(s);
    if (entry.expiresAt && (!consent.expiresAt || consent.expiresAt > entry.expiresAt)) entry.expiresAt = consent.expiresAt;
    byPatient.set(patient.id, entry);
  }
  return [...byPatient.values()]
    .filter((e) => e.scopes.size > 0)
    .map((e) => ({
      patientId: e.patient.id,
      sections: RECORD_CATEGORIES.filter((c) => e.scopes.has(c)),
      displayName: e.scopes.has('demographics') ? `${e.patient.firstName} ${e.patient.lastName}` : null,
      expiresAt: e.expiresAt,
    }));
}
