/**
 * Administration: organisations, staff accounts, account status, break-glass review and the
 * audit trail. Admins never see clinical content (report §1.4): nothing here returns it.
 */
import { and, asc, desc, eq, getTableColumns, gte, ilike, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { db } from '../../db/client.js';
import {
  auditLogs,
  breakGlassAccesses,
  departments,
  doctorHospitals,
  doctors,
  hospitals,
  hospitalStaff,
  medications,
  pharmacies,
  pharmacyStaff,
  users,
} from '../../db/schema/index.js';
import { AppError } from '../../graphql/errors.js';
import { logger } from '../../lib/logger.js';
import { randomToken } from '../../lib/crypto.js';
import { issueOtp, resendWaitSeconds } from '../auth/otp.js';
import { sendOtp } from '../auth/otpDelivery.js';
import { hashPassword } from '../auth/password.js';
import { revokeAllForUser } from '../auth/sessions.js';
import { audit, type Caller } from '../shared/caller.js';
import {
  conflict,
  dateTime,
  isUniqueViolation,
  notFound,
  optionalText,
  paging,
  parseInput,
  phone,
  text,
  uuid,
} from '../shared/validation.js';

// ── Organisations ─────────────────────────────────────────────────────────

const OrganizationSchema = z.object({
  name: text(200, 'Name'),
  licenseNumber: text(50, 'License number'),
  governorate: text(100, 'Governorate'),
  city: text(100, 'City'),
  address: optionalText(300, 'Address'),
  phone,
});

export async function createHospital(caller: Caller, raw: unknown) {
  const input = parseInput(OrganizationSchema.extend({ email: z.email().nullish() }), raw);
  try {
    return await db.transaction(async (tx) => {
      const [h] = await tx.insert(hospitals).values({ ...input, email: input.email ?? null }).returning();
      await audit(tx, caller, { action: 'create', entityType: 'hospital', entityId: h!.id, details: { name: h!.name } });
      return h!;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('A hospital with this license number already exists.');
    throw err;
  }
}

export async function createPharmacy(caller: Caller, raw: unknown) {
  const input = parseInput(OrganizationSchema, raw);
  try {
    return await db.transaction(async (tx) => {
      const [p] = await tx.insert(pharmacies).values(input).returning();
      await audit(tx, caller, { action: 'create', entityType: 'pharmacy', entityId: p!.id, details: { name: p!.name } });
      return p!;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('A pharmacy with this license number already exists.');
    throw err;
  }
}

export async function createDepartment(caller: Caller, raw: unknown) {
  const input = parseInput(z.object({ hospitalId: uuid('hospital id'), name: text(100, 'Name') }), raw);
  const [h] = await db.select({ id: hospitals.id }).from(hospitals).where(eq(hospitals.id, input.hospitalId));
  if (!h) throw notFound('Hospital');
  try {
    return await db.transaction(async (tx) => {
      const [d] = await tx.insert(departments).values(input).returning();
      await audit(tx, caller, { action: 'create', entityType: 'department', entityId: d!.id, details: { name: d!.name } });
      return d!;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('This hospital already has a department with that name.');
    throw err;
  }
}

export async function createMedication(caller: Caller, raw: unknown) {
  const input = parseInput(
    z.object({
      genericName: text(200, 'Generic name'),
      brandName: optionalText(200, 'Brand name'),
      form: text(50, 'Form'),
      strength: optionalText(50, 'Strength'),
      atcCode: optionalText(10, 'ATC code'),
    }),
    raw,
  );
  return db.transaction(async (tx) => {
    const [m] = await tx.insert(medications).values(input).returning();
    await audit(tx, caller, { action: 'create', entityType: 'medication', entityId: m!.id, details: { genericName: m!.genericName } });
    return m!;
  });
}

// ── Staff accounts ────────────────────────────────────────────────────────

const StaffSchema = z
  .object({
    role: z.enum(['doctor', 'hospital_staff', 'pharmacist', 'admin']),
    email: z.email('Enter a valid email address.').max(254),
    fullName: text(200, 'Full name'),
    phone,
    specialty: optionalText(100, 'Specialty'),
    licenseNumber: optionalText(50, 'License number'),
    hospitalIds: z.array(uuid('hospital id')).max(20).default([]),
    hospitalId: uuid('hospital id').nullish(),
    jobTitle: optionalText(100, 'Job title'),
    pharmacyId: uuid('pharmacy id').nullish(),
  })
  .superRefine((v, ctx) => {
    const need = (ok: unknown, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
    };
    if (v.role === 'doctor') {
      need(v.specialty, 'specialty', 'Specialty is required for doctors.');
      need(v.licenseNumber, 'licenseNumber', 'License number is required for doctors.');
    }
    if (v.role === 'hospital_staff') need(v.hospitalId, 'hospitalId', 'Choose the hospital this person works at.');
    if (v.role === 'pharmacist') need(v.pharmacyId, 'pharmacyId', 'Choose the pharmacy this person works at.');
  });

/**
 * Creates a staff account and emails a 6-digit code. The person sets their own password with
 * `activateAccount(email, code, password)`; the admin never knows it. Until then the account
 * has a random, unknown password and cannot sign in.
 */
export async function createStaffAccount(caller: Caller, raw: unknown) {
  const input = parseInput(StaffSchema, raw);
  const email = input.email.trim().toLowerCase();

  // Organisations must exist (and be active) before anyone is attached to them.
  if (input.role === 'doctor' && input.hospitalIds.length) {
    const found = await db.select({ id: hospitals.id }).from(hospitals).where(inArray(hospitals.id, input.hospitalIds));
    if (found.length !== new Set(input.hospitalIds).size) throw notFound('One of the hospitals');
  }
  if (input.role === 'hospital_staff') {
    const [h] = await db.select({ id: hospitals.id }).from(hospitals).where(eq(hospitals.id, input.hospitalId!));
    if (!h) throw notFound('Hospital');
  }
  if (input.role === 'pharmacist') {
    const [p] = await db.select({ id: pharmacies.id }).from(pharmacies).where(eq(pharmacies.id, input.pharmacyId!));
    if (!p) throw notFound('Pharmacy');
  }

  const unusablePassword = await hashPassword(randomToken(32));
  let created: { user: typeof users.$inferSelect; code: string };
  try {
    created = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          email,
          phone: input.phone,
          passwordHash: unusablePassword,
          fullName: input.fullName,
          role: input.role,
          status: 'pending_verification',
        })
        .returning();
      const userId = user!.id;
      if (input.role === 'doctor') {
        const [d] = await tx
          .insert(doctors)
          .values({ userId, specialty: input.specialty!, licenseNumber: input.licenseNumber! })
          .returning({ id: doctors.id });
        const unique = [...new Set(input.hospitalIds)];
        if (unique.length) await tx.insert(doctorHospitals).values(unique.map((hospitalId) => ({ doctorId: d!.id, hospitalId })));
      } else if (input.role === 'hospital_staff') {
        await tx.insert(hospitalStaff).values({ userId, hospitalId: input.hospitalId!, jobTitle: input.jobTitle });
      } else if (input.role === 'pharmacist') {
        await tx.insert(pharmacyStaff).values({ userId, pharmacyId: input.pharmacyId!, licenseNumber: input.licenseNumber });
      }
      const code = await issueOtp(tx, userId, 'email_verification');
      await audit(tx, caller, {
        action: 'create',
        entityType: 'user',
        entityId: userId,
        details: { event: 'staff_account_created', role: input.role },
      });
      return { user: user!, code };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('An account with this email, phone or license number already exists.');
    throw err;
  }

  try {
    await sendOtp({ to: created.user.email, purpose: 'email_verification', code: created.code });
  } catch (err) {
    logger.error({ err }, 'Failed to deliver staff invitation code'); // they can ask for a new code
  }
  return created.user;
}

export async function setUserStatus(caller: Caller, raw: unknown) {
  const input = parseInput(
    z.object({ userId: uuid('user id'), status: z.enum(['active', 'suspended', 'deactivated']) }),
    raw,
  );
  if (input.userId === caller.actor.userId) throw conflict('You cannot change the status of your own account.');
  return db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, input.userId)).for('update');
    if (!user) throw notFound('User');
    if (user.status === 'pending_verification' && input.status === 'active') {
      throw conflict('This account has not been activated yet. The user must confirm the emailed code first.');
    }
    const [updated] = await tx.update(users).set({ status: input.status }).where(eq(users.id, user.id)).returning();
    let revoked = 0;
    if (input.status !== 'active') revoked = await revokeAllForUser(tx, user.id, 'account_disabled');
    await audit(tx, caller, {
      action: 'update',
      entityType: 'user',
      entityId: user.id,
      details: { event: 'status_changed', from: user.status, to: input.status, sessionsRevoked: revoked },
    });
    return updated!;
  });
}

const UserFilterSchema = paging.extend({
  role: z.enum(['patient', 'doctor', 'hospital_staff', 'pharmacist', 'admin']).nullish(),
  status: z.enum(['pending_verification', 'active', 'suspended', 'deactivated']).nullish(),
  search: z.string().trim().max(100).nullish(),
});

export function listUsers(raw: unknown) {
  const f = parseInput(UserFilterSchema, raw ?? {});
  const like = f.search ? `%${f.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  return db
    .select()
    .from(users)
    .where(
      and(
        f.role ? eq(users.role, f.role) : undefined,
        f.status ? eq(users.status, f.status) : undefined,
        like ? or(ilike(users.email, like), ilike(users.fullName, like)) : undefined,
      ),
    )
    .orderBy(asc(users.fullName))
    .limit(f.limit)
    .offset(f.offset);
}

// ── Staff list ────────────────────────────────────────────────────────────

const StaffFilterSchema = paging.extend({
  role: z.enum(['doctor', 'hospital_staff', 'pharmacist', 'admin']).nullish(),
  status: z.enum(['pending_verification', 'active', 'suspended', 'deactivated']).nullish(),
  search: z.string().trim().max(100).nullish(),
});

/** Staff accounts with where they work. Patients are never listed here. */
export async function listStaff(raw: unknown) {
  const f = parseInput(StaffFilterSchema, raw ?? {});
  const like = f.search ? `%${f.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
      role: users.role,
      status: users.status,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      doctorId: doctors.id,
      specialty: doctors.specialty,
      doctorLicense: doctors.licenseNumber,
      jobTitle: hospitalStaff.jobTitle,
      staffHospitalId: hospitalStaff.hospitalId,
      pharmacyId: pharmacyStaff.pharmacyId,
      pharmacistLicense: pharmacyStaff.licenseNumber,
    })
    .from(users)
    .leftJoin(doctors, eq(doctors.userId, users.id))
    .leftJoin(hospitalStaff, eq(hospitalStaff.userId, users.id))
    .leftJoin(pharmacyStaff, eq(pharmacyStaff.userId, users.id))
    .where(
      and(
        ne(users.role, 'patient'),
        f.role ? eq(users.role, f.role) : undefined,
        f.status ? eq(users.status, f.status) : undefined,
        like ? or(ilike(users.email, like), ilike(users.fullName, like)) : undefined,
      ),
    )
    .orderBy(asc(users.fullName))
    .limit(f.limit)
    .offset(f.offset);

  const doctorIds = rows.flatMap((r) => (r.doctorId ? [r.doctorId] : []));
  const links = doctorIds.length
    ? await db
        .select({ doctorId: doctorHospitals.doctorId, hospital: hospitals })
        .from(doctorHospitals)
        .innerJoin(hospitals, eq(hospitals.id, doctorHospitals.hospitalId))
        .where(inArray(doctorHospitals.doctorId, doctorIds))
        .orderBy(asc(hospitals.name))
    : [];
  const staffHospitalIds = [...new Set(rows.flatMap((r) => (r.staffHospitalId ? [r.staffHospitalId] : [])))];
  const staffHospitals = new Map(
    (staffHospitalIds.length ? await db.select().from(hospitals).where(inArray(hospitals.id, staffHospitalIds)) : []).map((h) => [h.id, h]),
  );
  const pharmacyIds = [...new Set(rows.flatMap((r) => (r.pharmacyId ? [r.pharmacyId] : [])))];
  const pharmacyById = new Map(
    (pharmacyIds.length ? await db.select().from(pharmacies).where(inArray(pharmacies.id, pharmacyIds)) : []).map((p) => [p.id, p]),
  );

  return rows.map(({ doctorLicense, pharmacistLicense, staffHospitalId, pharmacyId, ...r }) => ({
    ...r,
    licenseNumber: doctorLicense ?? pharmacistLicense,
    hospitals: r.doctorId
      ? links.filter((l) => l.doctorId === r.doctorId).map((l) => l.hospital)
      : staffHospitalId && staffHospitals.has(staffHospitalId)
        ? [staffHospitals.get(staffHospitalId)!]
        : [],
    pharmacy: pharmacyId ? (pharmacyById.get(pharmacyId) ?? null) : null,
  }));
}

/** Sends a new activation code to someone invited who has not activated their account yet. */
export async function resendStaffInvitation(caller: Caller, raw: unknown) {
  const input = parseInput(z.object({ userId: uuid('user id') }), raw);
  const [user] = await db.select().from(users).where(eq(users.id, input.userId));
  if (!user || user.role === 'patient') throw notFound('Staff account');
  if (user.status !== 'pending_verification') throw conflict('This account is already activated.');
  const wait = await resendWaitSeconds(db, user.id, 'email_verification');
  if (wait > 0) {
    throw new AppError('RATE_LIMITED', `Please wait ${wait} seconds before sending another code.`, { retryAfterSeconds: wait });
  }
  const code = await db.transaction(async (tx) => {
    const issued = await issueOtp(tx, user.id, 'email_verification');
    await audit(tx, caller, { action: 'update', entityType: 'user', entityId: user.id, details: { event: 'invitation_resent' } });
    return issued;
  });
  try {
    await sendOtp({ to: user.email, purpose: 'email_verification', code });
  } catch (err) {
    logger.error({ err }, 'Failed to deliver staff invitation code');
  }
  return true;
}

export async function addDoctorToHospital(caller: Caller, raw: unknown) {
  const input = parseInput(z.object({ doctorId: uuid('doctor id'), hospitalId: uuid('hospital id') }), raw);
  const [d] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.id, input.doctorId));
  if (!d) throw notFound('Doctor');
  const [h] = await db.select({ id: hospitals.id }).from(hospitals).where(eq(hospitals.id, input.hospitalId));
  if (!h) throw notFound('Hospital');
  await db.transaction(async (tx) => {
    await tx.insert(doctorHospitals).values(input).onConflictDoNothing();
    await audit(tx, caller, { action: 'update', entityType: 'doctor', entityId: input.doctorId, details: { event: 'hospital_added', hospitalId: input.hospitalId } });
  });
  return true;
}

export async function removeDoctorFromHospital(caller: Caller, raw: unknown) {
  const input = parseInput(z.object({ doctorId: uuid('doctor id'), hospitalId: uuid('hospital id') }), raw);
  return db.transaction(async (tx) => {
    const rows = await tx
      .delete(doctorHospitals)
      .where(and(eq(doctorHospitals.doctorId, input.doctorId), eq(doctorHospitals.hospitalId, input.hospitalId)))
      .returning();
    if (rows.length === 0) return false;
    await audit(tx, caller, { action: 'update', entityType: 'doctor', entityId: input.doctorId, details: { event: 'hospital_removed', hospitalId: input.hospitalId } });
    return true;
  });
}

// ── Break-glass review ────────────────────────────────────────────────────

const reviewer = alias(users, 'reviewer');
const breakGlassView = () =>
  db
    .select({
      id: breakGlassAccesses.id,
      patientId: breakGlassAccesses.patientId,
      userId: breakGlassAccesses.userId,
      doctorName: users.fullName,
      reason: breakGlassAccesses.reason,
      startedAt: breakGlassAccesses.startedAt,
      expiresAt: breakGlassAccesses.expiresAt,
      reviewedAt: breakGlassAccesses.reviewedAt,
      reviewOutcome: breakGlassAccesses.reviewOutcome,
      reviewedByName: reviewer.fullName,
    })
    .from(breakGlassAccesses)
    .innerJoin(users, eq(users.id, breakGlassAccesses.userId))
    .leftJoin(reviewer, eq(reviewer.id, breakGlassAccesses.reviewedBy));

export function listBreakGlass(raw: unknown) {
  const f = parseInput(paging.extend({ unreviewedOnly: z.boolean().default(true) }), raw ?? {});
  return breakGlassView()
    .where(f.unreviewedOnly ? isNull(breakGlassAccesses.reviewedAt) : undefined)
    .orderBy(desc(breakGlassAccesses.startedAt))
    .limit(f.limit)
    .offset(f.offset);
}

export async function reviewBreakGlass(caller: Caller, raw: unknown) {
  const input = parseInput(
    z.object({
      id: uuid('break-glass id'),
      outcome: z.enum(['justified', 'not_justified']),
      notes: optionalText(1000, 'Notes'),
    }),
    raw,
  );
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(breakGlassAccesses).where(eq(breakGlassAccesses.id, input.id)).for('update');
    if (!row) throw notFound('Emergency access');
    if (row.reviewedAt) throw conflict('This emergency access has already been reviewed.');
    const reviewOutcome = input.notes ? `${input.outcome}: ${input.notes}` : input.outcome;
    await tx
      .update(breakGlassAccesses)
      .set({ reviewedBy: caller.actor.userId, reviewedAt: new Date(), reviewOutcome })
      .where(eq(breakGlassAccesses.id, row.id));
    await audit(tx, caller, {
      action: 'update',
      entityType: 'break_glass_access',
      entityId: row.id,
      patientId: row.patientId,
      details: { event: 'break_glass_reviewed', outcome: input.outcome },
    });
  });
  const [view] = await breakGlassView().where(eq(breakGlassAccesses.id, input.id));
  return view!;
}

// ── Audit trail ───────────────────────────────────────────────────────────

const AuditFilterSchema = paging.extend({
  patientId: uuid('patient id').nullish(),
  actorUserId: uuid('user id').nullish(),
  action: z.string().max(40).nullish(),
  from: dateTime('From').nullish(),
  to: dateTime('To').nullish(),
});

export function listAuditEvents(raw: unknown) {
  const f = parseInput(AuditFilterSchema, raw ?? {});
  return db
    .select({ ...getTableColumns(auditLogs), actorName: users.fullName })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(
      and(
        f.patientId ? eq(auditLogs.patientId, f.patientId) : undefined,
        f.actorUserId ? eq(auditLogs.actorUserId, f.actorUserId) : undefined,
        f.action ? eq(auditLogs.action, f.action as never) : undefined,
        f.from ? gte(auditLogs.occurredAt, f.from) : undefined,
        f.to ? lte(auditLogs.occurredAt, f.to) : undefined,
      ),
    )
    .orderBy(desc(auditLogs.id))
    .limit(f.limit)
    .offset(f.offset);
}

/** "Who looked at my record": events on the patient's record by anyone other than the patient. */
export function listAccessLogForPatient(patientId: string, selfUserId: string, raw: unknown) {
  const f = parseInput(paging, raw ?? {});
  return db
    .select({
      id: auditLogs.id,
      occurredAt: auditLogs.occurredAt,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      actorRole: auditLogs.actorRole,
      actorName: users.fullName,
      details: auditLogs.details,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(
      and(
        eq(auditLogs.patientId, patientId),
        or(isNull(auditLogs.actorUserId), ne(auditLogs.actorUserId, selfUserId)),
      ),
    )
    .orderBy(desc(auditLogs.id))
    .limit(f.limit)
    .offset(f.offset);
}

