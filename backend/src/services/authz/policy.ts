/**
 * Layer 2 of authorization: may THIS user read or write THIS part of THIS patient's record?
 *
 *   decision = role cap  ∩  (own record  |  active consent scopes  |  active break-glass)
 *
 * - Role cap: the most a role can ever see or change, whatever the patient consents to.
 *   A pharmacist never sees diagnoses; an admin never sees clinical data (report §1.4, §3.3.4).
 * - Consent: granted by the patient to a doctor, a hospital (covers its doctors and staff)
 *   or a pharmacy, for chosen categories, optionally until a date.
 * - Break-glass: a doctor's time-limited emergency access with a recorded reason; covers every
 *   category in the doctor's cap and is always audited and reviewed.
 *
 * `evaluateAccess` is pure (no database) so the whole matrix can be tested exhaustively.
 * `decidePatientAccess` loads the facts from the database and calls it.
 */
import { and, eq, gt, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  breakGlassAccesses,
  consents,
  doctorHospitals,
  doctors,
  hospitalStaff,
  patients,
  pharmacyStaff,
  recordCategory,
} from '../../db/schema/index.js';
import { AppError } from '../../graphql/errors.js';
import type { AuthInfo } from '../auth/sessions.js';
import type { Role } from '../auth/tokens.js';

export type RecordCategory = (typeof recordCategory.enumValues)[number];
export const RECORD_CATEGORIES: readonly RecordCategory[] = recordCategory.enumValues;
export type AccessMode = 'read' | 'write';

type Caps = Readonly<Record<Exclude<Role, 'patient'>, ReadonlySet<RecordCategory>>>;
const set = (...c: RecordCategory[]) => new Set<RecordCategory>(c);

/** The most each role may READ from another person's record (consent can only narrow this). */
export const READ_CAP: Caps = {
  doctor: set(...RECORD_CATEGORIES),
  hospital_staff: set('demographics', 'encounters', 'labs', 'documents'),
  pharmacist: set('demographics', 'prescriptions'),
  admin: set(),
};

/** The most each role may WRITE into another person's record. */
export const WRITE_CAP: Caps = {
  doctor: set('encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'),
  hospital_staff: set('demographics', 'encounters', 'labs', 'documents'),
  pharmacist: set(), // dispensing is a separate action on a presented prescription
  admin: set(),
};

/** What a patient may change in their own record; clinical entries come from clinicians. */
export const PATIENT_SELF_WRITE: ReadonlySet<RecordCategory> = set('demographics');

export type AccessBasis = 'self' | 'consent' | 'break_glass';
export type DenyReason = 'ROLE_NOT_PERMITTED' | 'NOT_OWN_RECORD' | 'NO_CONSENT';

export type AccessDecision =
  | { allowed: true; basis: AccessBasis }
  | { allowed: false; reason: DenyReason };

export interface AccessFacts {
  role: Role;
  mode: AccessMode;
  category: RecordCategory;
  /** The patient record belongs to the user. */
  isSelf: boolean;
  /** Union of scopes from every consent that currently applies to this user. */
  consentScopes: ReadonlySet<RecordCategory>;
  /** The user has an open break-glass on this patient. */
  breakGlass: boolean;
}

/** Pure decision. Order matters: role cap first, so consent can never widen a role. */
export function evaluateAccess(f: AccessFacts): AccessDecision {
  if (f.role === 'patient') {
    if (!f.isSelf) return { allowed: false, reason: 'NOT_OWN_RECORD' };
    if (f.mode === 'read' || PATIENT_SELF_WRITE.has(f.category)) return { allowed: true, basis: 'self' };
    return { allowed: false, reason: 'ROLE_NOT_PERMITTED' };
  }

  const cap = (f.mode === 'read' ? READ_CAP : WRITE_CAP)[f.role];
  if (!cap.has(f.category)) return { allowed: false, reason: 'ROLE_NOT_PERMITTED' };

  if (f.role === 'doctor' && f.breakGlass) return { allowed: true, basis: 'break_glass' };
  if (f.consentScopes.has(f.category)) return { allowed: true, basis: 'consent' };
  return { allowed: false, reason: 'NO_CONSENT' };
}

// ── Database side ─────────────────────────────────────────────────────────

/** Who the user is in the organisation model; loaded once per request. */
export interface ActorProfile {
  userId: string;
  role: Role;
  patientId: string | null;
  doctorId: string | null;
  hospitalIds: string[];
  pharmacyId: string | null;
}

export async function loadActorProfile(auth: Pick<AuthInfo, 'userId' | 'role'>): Promise<ActorProfile> {
  const profile: ActorProfile = {
    userId: auth.userId,
    role: auth.role,
    patientId: null,
    doctorId: null,
    hospitalIds: [],
    pharmacyId: null,
  };
  switch (auth.role) {
    case 'patient': {
      const [p] = await db.select({ id: patients.id }).from(patients).where(eq(patients.userId, auth.userId)).limit(1);
      profile.patientId = p?.id ?? null;
      break;
    }
    case 'doctor': {
      const [d] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.userId, auth.userId)).limit(1);
      profile.doctorId = d?.id ?? null;
      if (d) {
        const rows = await db
          .select({ hospitalId: doctorHospitals.hospitalId })
          .from(doctorHospitals)
          .where(eq(doctorHospitals.doctorId, d.id));
        profile.hospitalIds = rows.map((r) => r.hospitalId);
      }
      break;
    }
    case 'hospital_staff': {
      const [s] = await db
        .select({ hospitalId: hospitalStaff.hospitalId })
        .from(hospitalStaff)
        .where(eq(hospitalStaff.userId, auth.userId))
        .limit(1);
      profile.hospitalIds = s ? [s.hospitalId] : [];
      break;
    }
    case 'pharmacist': {
      const [s] = await db
        .select({ pharmacyId: pharmacyStaff.pharmacyId })
        .from(pharmacyStaff)
        .where(eq(pharmacyStaff.userId, auth.userId))
        .limit(1);
      profile.pharmacyId = s?.pharmacyId ?? null;
      break;
    }
    case 'admin':
      break;
  }
  return profile;
}

/**
 * "Now" for time-window checks. Defaults to the DATABASE clock, because grantedAt/startedAt
 * are stamped by the database: comparing them with the app server's clock breaks as soon as
 * the two clocks differ by a few milliseconds. Pass a Date only to evaluate a fixed moment.
 */
type At = Date | undefined;
const nowSql = (at: At) => at ?? sql`now()`;

/**
 * "Has it started?" grantedAt/startedAt are stamped by the database at creation. When the
 * database clock is stepped backwards (time sync, a VM clock correction: we measured steps of
 * ~200 ms and drift of ~1 s under Docker), something created a moment ago briefly has a start
 * time after now(), and a strict `start <= now()` would refuse a patient's brand-new consent
 * while the doctor waits. A minute of slack absorbs that; a start genuinely in the future
 * (hours or days) is still ignored. A check at a fixed moment (`at`) stays strict.
 */
const CLOCK_SLACK = sql`interval '1 minute'`;
const startedBy = (column: Parameters<typeof lte>[0], at: At) => (at ? lte(column, at) : lte(column, sql`now() + ${CLOCK_SLACK}`));

/** Scopes from consents that are active now and name this user, their hospital(s) or pharmacy. */
export async function applicableConsentScopes(
  actor: ActorProfile,
  patientId: string,
  at?: Date,
): Promise<Set<RecordCategory>> {
  const now = nowSql(at);
  const grantee: SQL[] = [];
  if (actor.doctorId) grantee.push(eq(consents.granteeDoctorId, actor.doctorId));
  if (actor.hospitalIds.length) grantee.push(inArray(consents.granteeHospitalId, actor.hospitalIds));
  if (actor.pharmacyId) grantee.push(eq(consents.granteePharmacyId, actor.pharmacyId));
  if (grantee.length === 0) return new Set();

  const rows = await db
    .select({ scopes: consents.scopes })
    .from(consents)
    .where(
      and(
        eq(consents.patientId, patientId),
        eq(consents.status, 'active'),
        isNull(consents.revokedAt),
        startedBy(consents.grantedAt, at),
        or(isNull(consents.expiresAt), gt(consents.expiresAt, now)),
        or(...grantee),
      ),
    );
  return new Set(rows.flatMap((r) => r.scopes));
}

/** True if this doctor has an open (started, unexpired) break-glass on the patient. */
export async function hasActiveBreakGlass(actor: ActorProfile, patientId: string, at?: Date): Promise<boolean> {
  if (actor.role !== 'doctor') return false;
  const now = nowSql(at);
  const [row] = await db
    .select({ id: breakGlassAccesses.id })
    .from(breakGlassAccesses)
    .where(
      and(
        eq(breakGlassAccesses.patientId, patientId),
        eq(breakGlassAccesses.userId, actor.userId),
        startedBy(breakGlassAccesses.startedAt, at),
        gt(breakGlassAccesses.expiresAt, now),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** When this doctor's open emergency access to the patient ends (the latest, if several), or null. */
export async function activeBreakGlassUntil(actor: ActorProfile, patientId: string): Promise<Date | null> {
  if (actor.role !== 'doctor') return null;
  const [row] = await db
    .select({ until: sql<Date | null>`max(${breakGlassAccesses.expiresAt})`.mapWith((v: string | Date | null) => (v ? new Date(v) : null)) })
    .from(breakGlassAccesses)
    .where(
      and(
        eq(breakGlassAccesses.patientId, patientId),
        eq(breakGlassAccesses.userId, actor.userId),
        startedBy(breakGlassAccesses.startedAt, undefined),
        gt(breakGlassAccesses.expiresAt, sql`now()`),
      ),
    );
  return row?.until ?? null;
}

/** Gathers the facts from the database and decides. */
export async function decidePatientAccess(
  actor: ActorProfile,
  patientId: string,
  category: RecordCategory,
  mode: AccessMode,
  now?: Date,
): Promise<AccessDecision> {
  // Short-circuit roles that can't get there at all, without touching the database.
  if (actor.role === 'admin') return { allowed: false, reason: 'ROLE_NOT_PERMITTED' };
  if (actor.role === 'patient') {
    return evaluateAccess({
      role: 'patient',
      mode,
      category,
      isSelf: actor.patientId === patientId,
      consentScopes: new Set(),
      breakGlass: false,
    });
  }
  const cap = (mode === 'read' ? READ_CAP : WRITE_CAP)[actor.role];
  if (!cap.has(category)) return { allowed: false, reason: 'ROLE_NOT_PERMITTED' };

  const [consentScopes, breakGlass] = await Promise.all([
    applicableConsentScopes(actor, patientId, now),
    hasActiveBreakGlass(actor, patientId, now),
  ]);
  return evaluateAccess({ role: actor.role, mode, category, isSelf: false, consentScopes, breakGlass });
}

/** Every category the user may currently read for this patient (for building a filtered timeline). */
export async function readableCategories(actor: ActorProfile, patientId: string, now?: Date): Promise<RecordCategory[]> {
  if (actor.role === 'admin') return [];
  const isSelf = actor.role === 'patient' && actor.patientId === patientId;
  const [consentScopes, breakGlass] =
    actor.role === 'patient'
      ? [new Set<RecordCategory>(), false]
      : await Promise.all([applicableConsentScopes(actor, patientId, now), hasActiveBreakGlass(actor, patientId, now)]);
  return RECORD_CATEGORIES.filter(
    (category) =>
      evaluateAccess({ role: actor.role, mode: 'read', category, isSelf, consentScopes, breakGlass }).allowed,
  );
}

const DENY_MESSAGES: Record<DenyReason, string> = {
  ROLE_NOT_PERMITTED: 'Your role does not allow access to this part of the record.',
  NOT_OWN_RECORD: 'You can only access your own record.',
  NO_CONSENT: 'The patient has not given you access to this part of their record.',
};

/** Throws FORBIDDEN with a reason unless access is allowed; returns the basis (for auditing). */
export async function requirePatientAccess(
  actor: ActorProfile,
  patientId: string,
  category: RecordCategory,
  mode: AccessMode,
): Promise<AccessBasis> {
  const decision = await decidePatientAccess(actor, patientId, category, mode);
  if (!decision.allowed) {
    throw new AppError('FORBIDDEN', DENY_MESSAGES[decision.reason], { reason: decision.reason, category, mode });
  }
  return decision.basis;
}
