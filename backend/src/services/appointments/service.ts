/**
 * Appointments (Step 4.3): the patient asks, the clinic replies.
 *
 * - A patient asks a doctor for a time, at one of the hospitals the doctor works at or at the
 *   doctor's own clinic (no hospital), with a reason.
 * - The doctor, or the desk of that hospital, confirms it (at the asked time or another, with a
 *   note), declines it with a note, and afterwards marks it done or missed.
 * - The patient can cancel an upcoming one. Each change is audited and the other side is told.
 *
 * Asking for an appointment shares only the patient's name, age and reason with that clinic; it
 * does not open their record (that still needs consent).
 */
import { and, asc, desc, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../../db/client.js';
import { appointments, doctorHospitals, doctors, hospitals, patients, users } from '../../db/schema/index.js';
import { badInput } from '../../graphql/errors.js';
import { ageOn } from '../../lib/age.js';
import { notify } from '../notifications/index.js';
import { audit, type Caller } from '../shared/caller.js';
import { conflict, dateTime, notFound, optionalText, parseInput, text, uuid } from '../shared/validation.js';

export const DEFAULT_MINUTES = 30;
export const MAX_OPEN_REQUESTS = 3;
const MAX_DAYS_AHEAD = 180;
const MIN_LEAD_MS = 60 * 60_000;

const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** "Mon 4 Jan, 10:30" in Cairo time, for notification text. */
export const formatWhen = (d: Date) => when.format(d);

const doctorUser = alias(users, 'doctor_user');
const columns = {
  id: appointments.id,
  status: appointments.status,
  start: appointments.scheduledStart,
  end: appointments.scheduledEnd,
  requestedStart: appointments.requestedStart,
  reason: appointments.reason,
  responseNote: appointments.responseNote,
  cancelledBy: appointments.cancelledBy,
  createdAt: appointments.createdAt,
  patientId: appointments.patientId,
  patientUserId: patients.userId,
  patientFirstName: patients.firstName,
  patientLastName: patients.lastName,
  patientDob: patients.dateOfBirth,
  doctorId: appointments.doctorId,
  doctorUserId: doctors.userId,
  doctorName: doctorUser.fullName,
  doctorSpecialty: doctors.specialty,
  hospitalId: appointments.hospitalId,
  hospitalName: hospitals.name,
};

const baseQuery = () =>
  db
    .select(columns)
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(doctorUser, eq(doctorUser.id, doctors.userId))
    .leftJoin(hospitals, eq(hospitals.id, appointments.hospitalId));

type Row = Awaited<ReturnType<typeof baseQuery>>[number];

/** What the API returns. The patient's name and age are for the clinic; the patient sees their own. */
function present(r: Row) {
  return {
    id: r.id,
    status: r.status,
    start: r.start,
    end: r.end,
    requestedStart: r.requestedStart,
    reason: r.reason,
    responseNote: r.responseNote,
    cancelledByPatient: r.status === 'cancelled' ? r.cancelledBy === r.patientUserId : null,
    patientId: r.patientId,
    patientName: `${r.patientFirstName} ${r.patientLastName}`,
    patientAge: ageOn(r.patientDob),
    doctorId: r.doctorId,
    doctorName: r.doctorName,
    doctorSpecialty: r.doctorSpecialty,
    hospitalId: r.hospitalId,
    hospitalName: r.hospitalName,
    createdAt: r.createdAt,
  };
}

function ownPatientId(caller: Caller): string {
  if (!caller.actor.patientId) throw notFound('Your patient record');
  return caller.actor.patientId;
}

const place = (r: { hospitalName: string | null; doctorName: string }) => r.hospitalName ?? `${r.doctorName}’s clinic`;

// ── Patients ──────────────────────────────────────────────────────────────

export async function myAppointments(caller: Caller) {
  const rows = await baseQuery()
    .where(eq(appointments.patientId, ownPatientId(caller)))
    .orderBy(desc(appointments.scheduledStart));
  return rows.map(present);
}

const RequestSchema = z.object({
  doctorId: uuid('doctor'),
  hospitalId: uuid('hospital').nullish(),
  start: dateTime('Time'),
  reason: text(500, 'Reason'),
});

export async function requestAppointment(caller: Caller, raw: unknown) {
  const patientId = ownPatientId(caller);
  const input = parseInput(RequestSchema, raw);
  const now = Date.now();
  if (input.start.getTime() < now + MIN_LEAD_MS) throw badInput('Choose a time at least an hour from now.', 'start');
  if (input.start.getTime() > now + MAX_DAYS_AHEAD * 86_400_000) throw badInput(`Choose a time in the next ${MAX_DAYS_AHEAD} days.`, 'start');

  const [doctor] = await db
    .select({ userId: users.id, name: users.fullName, status: users.status })
    .from(doctors)
    .innerJoin(users, eq(users.id, doctors.userId))
    .where(eq(doctors.id, input.doctorId));
  if (!doctor || doctor.status !== 'active') throw notFound('Doctor');
  let hospitalName: string | null = null;
  if (input.hospitalId) {
    const [h] = await db
      .select({ name: hospitals.name, isActive: hospitals.isActive })
      .from(doctorHospitals)
      .innerJoin(hospitals, eq(hospitals.id, doctorHospitals.hospitalId))
      .where(and(eq(doctorHospitals.doctorId, input.doctorId), eq(doctorHospitals.hospitalId, input.hospitalId)));
    if (!h || !h.isActive) throw badInput('This doctor doesn’t see patients at that hospital.', 'hospitalId');
    hospitalName = h.name;
  }

  const id = await db.transaction(async (tx) => {
    // Locks this patient's row so two requests at once can't both pass the limit.
    await tx.execute(sql`select 1 from ${patients} where ${patients.id} = ${patientId} for update`);
    const [open] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(appointments)
      .where(and(eq(appointments.patientId, patientId), eq(appointments.status, 'requested')));
    if (open!.n >= MAX_OPEN_REQUESTS) throw conflict(`You can have ${MAX_OPEN_REQUESTS} requests waiting for a reply at once. Cancel one or wait for a reply.`);
    const [a] = await tx
      .insert(appointments)
      .values({
        patientId,
        doctorId: input.doctorId,
        hospitalId: input.hospitalId ?? null,
        scheduledStart: input.start,
        scheduledEnd: new Date(input.start.getTime() + DEFAULT_MINUTES * 60_000),
        requestedStart: input.start,
        reason: input.reason,
        createdBy: caller.actor.userId,
      })
      .returning({ id: appointments.id });
    await audit(tx, caller, { action: 'create', entityType: 'appointment', entityId: a!.id, patientId, details: { doctorId: input.doctorId, hospitalId: input.hospitalId ?? null } });
    await notify(tx, doctor.userId, {
      type: 'appointment',
      title: 'New appointment request',
      body: `A patient asked for ${formatWhen(input.start)} at ${hospitalName ?? 'your clinic'}. Open Appointments to reply.`,
      data: { appointmentId: a!.id },
    });
    return a!.id;
  });
  return present((await baseQuery().where(eq(appointments.id, id)))[0]!);
}

export async function cancelMyAppointment(caller: Caller, id: string) {
  const patientId = ownPatientId(caller);
  const [r] = await baseQuery().where(and(eq(appointments.id, parseInput(uuid('appointment'), id)), eq(appointments.patientId, patientId)));
  if (!r) throw notFound('Appointment');
  if (r.status !== 'requested' && r.status !== 'confirmed') throw conflict('This appointment can no longer be cancelled.');
  if (r.start.getTime() <= Date.now()) throw conflict('This appointment has already started.');
  await db.transaction(async (tx) => {
    await tx.update(appointments).set({ status: 'cancelled', cancelledBy: caller.actor.userId }).where(eq(appointments.id, r.id));
    await audit(tx, caller, { action: 'update', entityType: 'appointment', entityId: r.id, patientId, details: { status: 'cancelled', by: 'patient' } });
    await notify(tx, r.doctorUserId, {
      type: 'appointment',
      title: 'Appointment cancelled',
      body: `The patient cancelled ${formatWhen(r.start)} at ${place(r)}.`,
      data: { appointmentId: r.id },
    });
  });
  return present((await baseQuery().where(eq(appointments.id, r.id)))[0]!);
}

// ── Clinics: the doctor, or the desk of the appointment's hospital ────────

/** Appointments the caller's clinic handles: a doctor's own, or those at a staff member's hospitals. */
function clinicScope(caller: Caller) {
  const { doctorId, hospitalIds, role } = caller.actor;
  if (role === 'doctor' && doctorId) return eq(appointments.doctorId, doctorId);
  if (role === 'hospital_staff' && hospitalIds.length > 0) return inArray(appointments.hospitalId, hospitalIds);
  return sql`false`;
}

/**
 * Upcoming: every request waiting for a reply, then what is booked from earlier today on, soonest
 * first. Past: what has started, newest first (the last 200). Viewing the list is audited.
 */
export async function clinicAppointments(caller: Caller, past: boolean) {
  // "Earlier today" without depending on the server's time zone: the last 12 hours.
  const recent = new Date(Date.now() - 12 * 3600_000);
  const rows = past
    ? await baseQuery()
        .where(and(clinicScope(caller), lt(appointments.scheduledStart, new Date())))
        .orderBy(desc(appointments.scheduledStart))
        .limit(200)
    : await baseQuery()
        .where(and(clinicScope(caller), or(eq(appointments.status, 'requested'), gte(appointments.scheduledEnd, recent))))
        .orderBy(asc(appointments.scheduledStart));
  await db.transaction((tx) => audit(tx, caller, { action: 'read', entityType: 'appointment_list', details: { past, count: rows.length } }));
  return rows.map(present);
}

async function loadForClinic(caller: Caller, id: string) {
  const [r] = await baseQuery().where(and(eq(appointments.id, parseInput(uuid('appointment'), id)), clinicScope(caller)));
  if (!r) throw notFound('Appointment');
  return r;
}

const ConfirmSchema = z.object({
  start: dateTime('Time').nullish(),
  durationMinutes: z.number().int().min(5, 'At least 5 minutes.').max(240, 'At most 4 hours.').nullish(),
  note: optionalText(500, 'Note'),
});

/** Confirms a request, at the asked time or another; also moves a confirmed one. The patient is told. */
export async function confirmAppointment(caller: Caller, id: string, raw: unknown) {
  const r = await loadForClinic(caller, id);
  const input = parseInput(ConfirmSchema, raw ?? {});
  if (r.status !== 'requested' && r.status !== 'confirmed') throw conflict('Only a request or a confirmed appointment can be confirmed.');
  const start = input.start ?? r.start;
  if (start.getTime() <= Date.now()) throw badInput('Choose a time in the future.', 'start');
  const minutes = input.durationMinutes ?? Math.round((r.end.getTime() - r.start.getTime()) / 60_000);
  const moved = start.getTime() !== (r.requestedStart ?? r.start).getTime();
  if (moved && !input.note) throw badInput('Tell the patient why the time is different.', 'note');

  await db.transaction(async (tx) => {
    await tx
      .update(appointments)
      .set({ status: 'confirmed', scheduledStart: start, scheduledEnd: new Date(start.getTime() + minutes * 60_000), responseNote: input.note ?? null })
      .where(eq(appointments.id, r.id));
    await audit(tx, caller, { action: 'update', entityType: 'appointment', entityId: r.id, patientId: r.patientId, details: { status: 'confirmed', moved } });
    await notify(tx, r.patientUserId, {
      type: 'appointment',
      title: r.status === 'confirmed' ? 'Appointment moved' : 'Appointment confirmed',
      body: `${r.doctorName}, ${place(r)}: ${formatWhen(start)}.${moved && input.note ? ` ${input.note}` : ''}`,
      data: { appointmentId: r.id },
    });
  });
  return present((await baseQuery().where(eq(appointments.id, r.id)))[0]!);
}

/** Declines a request or cancels a confirmed appointment, with a note the patient sees. */
export async function declineAppointment(caller: Caller, id: string, rawNote: unknown) {
  const r = await loadForClinic(caller, id);
  const note = parseInput(text(500, 'Note'), rawNote);
  if (r.status !== 'requested' && r.status !== 'confirmed') throw conflict('This appointment is already closed.');
  await db.transaction(async (tx) => {
    await tx.update(appointments).set({ status: 'cancelled', cancelledBy: caller.actor.userId, responseNote: note }).where(eq(appointments.id, r.id));
    await audit(tx, caller, { action: 'update', entityType: 'appointment', entityId: r.id, patientId: r.patientId, details: { status: 'cancelled', by: 'clinic' } });
    await notify(tx, r.patientUserId, {
      type: 'appointment',
      title: r.status === 'requested' ? 'Appointment request declined' : 'Appointment cancelled by the clinic',
      body: `${r.doctorName}, ${place(r)}, ${formatWhen(r.start)}: ${note}`,
      data: { appointmentId: r.id },
    });
  });
  return present((await baseQuery().where(eq(appointments.id, r.id)))[0]!);
}

/** After a confirmed appointment has started: the patient came (completed) or didn't (no_show). */
export async function recordAppointmentOutcome(caller: Caller, id: string, outcome: unknown) {
  const r = await loadForClinic(caller, id);
  const status = parseInput(z.enum(['completed', 'no_show']), outcome);
  if (r.status !== 'confirmed') throw conflict('Only a confirmed appointment can be marked done or missed.');
  if (r.start.getTime() > Date.now()) throw conflict('This appointment hasn’t started yet.');
  await db.transaction(async (tx) => {
    await tx.update(appointments).set({ status }).where(eq(appointments.id, r.id));
    await audit(tx, caller, { action: 'update', entityType: 'appointment', entityId: r.id, patientId: r.patientId, details: { status } });
  });
  return present((await baseQuery().where(eq(appointments.id, r.id)))[0]!);
}

