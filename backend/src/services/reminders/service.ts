/**
 * In-app medicine reminders (Step 4.4). A patient sets times for a medicine on one of their
 * current prescriptions; each day at those times (in their time zone) they get a notification,
 * until the course ends (the item's days) or they stop it. In-app only: email and SMS are not planned.
 *
 * The scheduler (sendDueReminders) runs every minute. It sends the latest time that is due and
 * not yet sent, if it is at most 30 minutes old (a server that was down doesn't send a backlog).
 * A conditional update marks each time as sent, so two servers never send the same one twice.
 */
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { medicationReminders, medications, patients, prescriptionItems, prescriptions } from '../../db/schema/index.js';
import { logger } from '../../lib/logger.js';
import { addDays, dateIn, isTimeZone, zonedInstant } from '../../lib/zonedTime.js';
import { notify } from '../notifications/index.js';
import { effectiveStatus } from '../records/read.js';
import { audit, type Caller } from '../shared/caller.js';
import { conflict, notFound, parseInput, uuid } from '../shared/validation.js';

export const GRACE_MS = 30 * 60_000;
const ACTIVE_STATUSES = new Set(['issued', 'partially_dispensed', 'dispensed']);

function ownPatientId(caller: Caller): string {
  if (!caller.actor.patientId) throw notFound('Your patient record');
  return caller.actor.patientId;
}

const reminderQuery = () =>
  db
    .select({
      id: medicationReminders.id,
      patientId: medicationReminders.patientId,
      prescriptionItemId: medicationReminders.prescriptionItemId,
      times: medicationReminders.times,
      timeZone: medicationReminders.timeZone,
      startsOn: medicationReminders.startsOn,
      endsOn: medicationReminders.endsOn,
      lastSentFor: medicationReminders.lastSentFor,
      prescriptionId: prescriptions.id,
      prescriptionStatus: prescriptions.status,
      expiresAt: prescriptions.expiresAt,
      genericName: medications.genericName,
      strength: medications.strength,
      dosage: prescriptionItems.dosage,
      frequency: prescriptionItems.frequency,
      patientUserId: patients.userId,
    })
    .from(medicationReminders)
    .innerJoin(prescriptionItems, eq(prescriptionItems.id, medicationReminders.prescriptionItemId))
    .innerJoin(prescriptions, eq(prescriptions.id, prescriptionItems.prescriptionId))
    .innerJoin(medications, eq(medications.id, prescriptionItems.medicationId))
    .innerJoin(patients, eq(patients.id, medicationReminders.patientId));

type Row = Awaited<ReturnType<typeof reminderQuery>>[number];
const present = (r: Row) => ({
  id: r.id,
  prescriptionItemId: r.prescriptionItemId,
  prescriptionId: r.prescriptionId,
  medicine: r.genericName,
  strength: r.strength,
  dosage: r.dosage,
  frequency: r.frequency,
  times: r.times,
  timeZone: r.timeZone,
  startsOn: r.startsOn,
  endsOn: r.endsOn,
});

/** The patient's active reminders. */
export async function myReminders(caller: Caller) {
  const rows = await reminderQuery().where(and(eq(medicationReminders.patientId, ownPatientId(caller)), isNull(medicationReminders.stoppedAt)));
  return rows.map(present).sort((a, b) => a.medicine.localeCompare(b.medicine));
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const SetSchema = z.object({
  prescriptionItemId: uuid('medicine'),
  times: z
    .array(z.string().regex(TIME, 'Enter times like 08:00.'))
    .min(1, 'Add at least one time.')
    .max(6, 'At most 6 times a day.')
    .transform((v) => [...new Set(v)].sort()),
  timeZone: z.string().max(64).refine(isTimeZone, 'Unknown time zone.'),
});

/**
 * Sets the reminder times for a medicine on one of the patient's current prescriptions, or
 * changes them if it already has a reminder. Times already past today aren't sent for today.
 */
export async function setReminder(caller: Caller, raw: unknown) {
  const patientId = ownPatientId(caller);
  const input = parseInput(SetSchema, raw);
  const [item] = await db
    .select({ id: prescriptionItems.id, durationDays: prescriptionItems.durationDays, status: prescriptions.status, expiresAt: prescriptions.expiresAt })
    .from(prescriptionItems)
    .innerJoin(prescriptions, eq(prescriptions.id, prescriptionItems.prescriptionId))
    .where(and(eq(prescriptionItems.id, input.prescriptionItemId), eq(prescriptions.patientId, patientId)));
  if (!item) throw notFound('Medicine');
  // Current: not cancelled, and still within the prescription's validity (collected or not).
  if (!ACTIVE_STATUSES.has(effectiveStatus(item)) || item.expiresAt.getTime() <= Date.now())
    throw conflict('Reminders are only for medicines on a current prescription.');

  const now = new Date();
  const id = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: medicationReminders.id })
      .from(medicationReminders)
      .where(and(eq(medicationReminders.prescriptionItemId, item.id), isNull(medicationReminders.stoppedAt)));
    if (existing) {
      await tx.update(medicationReminders).set({ times: input.times, timeZone: input.timeZone, lastSentFor: now }).where(eq(medicationReminders.id, existing.id));
      await audit(tx, caller, { action: 'update', entityType: 'medication_reminder', entityId: existing.id, patientId, details: { times: input.times } });
      return existing.id;
    }
    const startsOn = dateIn(now, input.timeZone);
    const [created] = await tx
      .insert(medicationReminders)
      .values({
        patientId,
        prescriptionItemId: item.id,
        times: input.times,
        timeZone: input.timeZone,
        startsOn,
        endsOn: item.durationDays ? addDays(startsOn, item.durationDays - 1) : null,
        lastSentFor: now,
      })
      .returning({ id: medicationReminders.id });
    await audit(tx, caller, { action: 'create', entityType: 'medication_reminder', entityId: created!.id, patientId, details: { times: input.times } });
    return created!.id;
  });
  return present((await reminderQuery().where(eq(medicationReminders.id, id)))[0]!);
}

export async function stopReminder(caller: Caller, rawId: unknown) {
  const patientId = ownPatientId(caller);
  const id = parseInput(uuid('reminder'), rawId);
  return db.transaction(async (tx) => {
    const [stopped] = await tx
      .update(medicationReminders)
      .set({ stoppedAt: new Date() })
      .where(and(eq(medicationReminders.id, id), eq(medicationReminders.patientId, patientId), isNull(medicationReminders.stoppedAt)))
      .returning({ id: medicationReminders.id });
    if (!stopped) throw notFound('Reminder');
    await audit(tx, caller, { action: 'delete', entityType: 'medication_reminder', entityId: id, patientId });
    return true;
  });
}

/** The latest of a reminder's times that is due at `now` and not yet sent, if any. */
export function dueSlot(r: Pick<Row, 'times' | 'timeZone' | 'startsOn' | 'endsOn' | 'lastSentFor'>, now: Date): Date | null {
  const today = dateIn(now, r.timeZone);
  let best: Date | null = null;
  for (const date of [addDays(today, -1), today]) {
    if (date < r.startsOn || (r.endsOn && date > r.endsOn)) continue;
    for (const time of r.times) {
      const at = zonedInstant(date, time, r.timeZone);
      if (at > now || now.getTime() - at.getTime() > GRACE_MS) continue;
      if (r.lastSentFor && at <= r.lastSentFor) continue;
      if (!best || at > best) best = at;
    }
  }
  return best;
}

/** Sends every reminder that is due; ends reminders whose course is over. Returns how many were sent. */
export async function sendDueReminders(now = new Date()): Promise<number> {
  const rows = await reminderQuery().where(isNull(medicationReminders.stoppedAt));
  let sent = 0;
  for (const r of rows) {
    // Cancelled, or expired before it was collected: nothing left to take.
    const finished = !ACTIVE_STATUSES.has(effectiveStatus({ status: r.prescriptionStatus, expiresAt: r.expiresAt }, now.getTime()));
    // The last day of the course is over (once its last time could no longer be sent).
    const courseOver = r.endsOn !== null && now.getTime() > zonedInstant(addDays(r.endsOn, 1), '00:00', r.timeZone).getTime() + GRACE_MS;
    if (finished || courseOver) {
      await db.update(medicationReminders).set({ stoppedAt: now }).where(eq(medicationReminders.id, r.id));
      continue;
    }
    const slot = dueSlot(r, now);
    if (!slot) continue;
    await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(medicationReminders)
        .set({ lastSentFor: slot })
        .where(and(eq(medicationReminders.id, r.id), or(isNull(medicationReminders.lastSentFor), lt(medicationReminders.lastSentFor, slot))))
        .returning({ id: medicationReminders.id });
      if (!claimed) return;
      await notify(tx, r.patientUserId, {
        type: 'reminder',
        title: `Time for your ${r.genericName}`,
        body: `${[r.dosage, r.frequency].filter(Boolean).join(', ')}.`,
        data: { reminderId: r.id, prescriptionId: r.prescriptionId },
      });
      sent++;
    });
  }
  return sent;
}

/** Runs sendDueReminders every minute. Returns a function that stops it. */
export function startReminderScheduler(intervalMs = 60_000): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const sent = await sendDueReminders();
      if (sent > 0) logger.info({ sent }, 'Medicine reminders sent');
    } catch (err) {
      logger.error({ err }, 'Sending medicine reminders failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

