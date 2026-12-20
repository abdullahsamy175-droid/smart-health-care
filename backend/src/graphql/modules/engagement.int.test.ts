import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/client.js';
import { appointments, auditLogs, medicationReminders, notifications, patientAllergies, patientChronicConditions, patients } from '../../db/schema/index.js';
import { verifyAuditChain } from '../../services/audit/index.js';
import { dueSlot, sendDueReminders } from '../../services/reminders/service.js';
import { buildWorld, type World } from '../../test/fixtures.js';
import { firstErrorCode, resetDatabase, startTestServer, type TestServer } from '../../test/helpers.js';

let api: TestServer;
let w: World;
beforeAll(async () => {
  api = await startTestServer();
});
afterAll(async () => {
  await api.close();
});
beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld(api);
});

const titlesFor = async (userId: string) =>
  (await db.select({ title: notifications.title, type: notifications.type }).from(notifications).where(eq(notifications.userId, userId))).map((n) => `${n.type}: ${n.title}`);

describe('emergency QR card', () => {
  const CARD = `id shows token lastUsedAt`;
  const SCAN = `query($t: String!) { emergencyCard(token: $t) { shows firstName lastName age gender bloodType allergies { name severity reaction } conditions { name icd10Code } emergencyContact { name phone relation } } }`;
  const scan = (token: string, auth?: string) => api.gql(SCAN, { t: token }, auth ? { token: auth } : {});

  beforeEach(async () => {
    await db.update(patients).set({ bloodType: 'O+', emergencyContactName: 'Ali Mahmoud', emergencyContactPhone: '+201001234567', emergencyContactRelation: 'Father' }).where(eq(patients.id, w.p1));
    await db.insert(patientAllergies).values([
      { patientId: w.p1, medicationId: w.meds.amoxicillin, allergen: 'Amoxicillin', severity: 'severe', reaction: 'Hives', recordedBy: w.docA.userId },
      { patientId: w.p1, allergen: 'House dust mite', severity: 'mild', recordedBy: w.docA.userId },
      { patientId: w.p1, allergen: 'Penicillin', severity: 'moderate', isActive: false, recordedBy: w.docA.userId },
    ]);
    await db.insert(patientChronicConditions).values({ patientId: w.p1, conditionName: 'Asthma', icd10Code: 'J45.40', recordedBy: w.docA.userId });
  });

  it('opens without signing in, shows what the patient chose, and tells the patient', async () => {
    const made = await api.gql(`mutation { createEmergencyCard(shows: [emergency_contact, allergies, name_age, blood_type, conditions]) { ${CARD} } }`, {}, { token: w.patient1.token });
    expect(made.errors).toBeUndefined();
    const card = made.data!.createEmergencyCard;
    expect(card.shows).toEqual(['name_age', 'blood_type', 'allergies', 'conditions', 'emergency_contact']);
    expect(card.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // The patient can show the same QR again later.
    const mine = await api.gql(`{ myEmergencyCard { ${CARD} } }`, {}, { token: w.patient1.token });
    expect(mine.data!.myEmergencyCard.token).toBe(card.token);

    const first = await scan(card.token);
    expect(first.errors).toBeUndefined();
    expect(first.data!.emergencyCard).toEqual({
      shows: ['name_age', 'blood_type', 'allergies', 'conditions', 'emergency_contact'],
      firstName: 'Sara',
      lastName: 'Ali',
      age: expect.any(Number),
      gender: 'female',
      bloodType: 'O+',
      // Current allergies only, most severe first.
      allergies: [
        { name: 'Amoxicillin', severity: 'severe', reaction: 'Hives' },
        { name: 'House dust mite', severity: 'mild', reaction: null },
      ],
      conditions: [{ name: 'Asthma', icd10Code: 'J45.40' }],
      emergencyContact: { name: 'Ali Mahmoud', phone: '+201001234567', relation: 'Father' },
    });

    // Each scan is audited and shown in the patient's access log; the patient is told once per 10 minutes.
    await scan(card.token);
    const scans = await db.select().from(auditLogs).where(and(eq(auditLogs.entityType, 'emergency_card'), eq(auditLogs.action, 'read')));
    expect(scans).toHaveLength(2);
    expect(scans[0]).toMatchObject({ actorUserId: null, patientId: w.p1 });
    expect(await titlesFor(w.patient1.userId)).toEqual(['security: Your emergency card was opened']);
    const log = await api.gql(`{ myAccessLog { action entityType actorName } }`, {}, { token: w.patient1.token });
    expect(log.data!.myAccessLog.filter((e: { entityType: string }) => e.entityType === 'emergency_card')).toEqual([
      { action: 'read', entityType: 'emergency_card', actorName: null },
      { action: 'read', entityType: 'emergency_card', actorName: null },
    ]);

    // A signed-in clinician who scans it is named in the log.
    await scan(card.token, w.docB.token);
    const named = await api.gql(`{ myAccessLog { entityType actorName actorRole } }`, {}, { token: w.patient1.token });
    expect(named.data!.myAccessLog[0]).toEqual({ entityType: 'emergency_card', actorName: 'Dr Karim Fathy', actorRole: 'doctor' });
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it('changes what it shows on the same QR; replacing or turning it off stops the old QR', async () => {
    const made = await api.gql(`mutation { createEmergencyCard(shows: [name_age, blood_type, allergies, conditions, emergency_contact]) { ${CARD} } }`, {}, { token: w.patient1.token });
    const first = made.data!.createEmergencyCard.token as string;

    const changed = await api.gql(`mutation { updateEmergencyCard(shows: [blood_type, allergies]) { ${CARD} } }`, {}, { token: w.patient1.token });
    expect(changed.data!.updateEmergencyCard).toMatchObject({ shows: ['blood_type', 'allergies'], token: first });
    expect((await scan(first)).data!.emergencyCard).toMatchObject({ firstName: null, age: null, bloodType: 'O+', conditions: null, emergencyContact: null });

    const replaced = await api.gql(`mutation { createEmergencyCard(shows: [blood_type]) { ${CARD} } }`, {}, { token: w.patient1.token });
    const second = replaced.data!.createEmergencyCard.token as string;
    expect(second).not.toBe(first);
    expect((await scan(first)).data!.emergencyCard).toBeNull();
    expect((await scan(second)).data!.emergencyCard.bloodType).toBe('O+');

    const off = await api.gql(`mutation { revokeEmergencyCard }`, {}, { token: w.patient1.token });
    expect(off.data!.revokeEmergencyCard).toBe(true);
    expect((await scan(second)).data!.emergencyCard).toBeNull();
    expect((await api.gql(`mutation { revokeEmergencyCard }`, {}, { token: w.patient1.token })).data!.revokeEmergencyCard).toBe(false);
    expect((await api.gql(`{ myEmergencyCard { id } }`, {}, { token: w.patient1.token })).data!.myEmergencyCard).toBeNull();
    expect(firstErrorCode(await api.gql(`mutation { updateEmergencyCard(shows: [blood_type]) { id } }`, {}, { token: w.patient1.token }))).toBe('NOT_FOUND');
  });

  it('rejects empty choices, other roles and made-up tokens', async () => {
    expect(firstErrorCode(await api.gql(`mutation { createEmergencyCard(shows: []) { id } }`, {}, { token: w.patient1.token }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await api.gql(`{ myEmergencyCard { id } }`, {}, { token: w.docA.token }))).toBe('FORBIDDEN');
    expect(firstErrorCode(await api.gql(`mutation { createEmergencyCard(shows: [blood_type]) { id } }`, {}, {}))).toBe('UNAUTHENTICATED');
    expect((await scan('not a token')).data!.emergencyCard).toBeNull();
    expect((await scan('A'.repeat(43))).data!.emergencyCard).toBeNull();
    // Another patient has no card of their own just because Sara has one.
    await api.gql(`mutation { createEmergencyCard(shows: [blood_type]) { id } }`, {}, { token: w.patient1.token });
    expect((await api.gql(`{ myEmergencyCard { id } }`, {}, { token: w.patient2.token })).data!.myEmergencyCard).toBeNull();
  });
});

describe('appointments', () => {
  const APPT = `id status start end requestedStart reason responseNote cancelledByPatient patientName doctorName hospitalName`;
  const inDays = (days: number, hour = 10) => {
    const d = new Date(Date.now() + days * 86_400_000);
    d.setUTCHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const ask = (token: string, input: Record<string, unknown>) => api.gql(`mutation($i: RequestAppointmentInput!) { requestAppointment(input: $i) { ${APPT} } }`, { i: input }, { token });
  const clinic = (token: string, past = false) => api.gql(`query($p: Boolean) { clinicAppointments(past: $p) { ${APPT} } }`, { p: past }, { token });

  it('patient asks, the hospital desk confirms another time with a note, the patient is told', async () => {
    const r = await ask(w.patient1.token, { doctorId: w.doctorAId, hospitalId: w.hospitalId, start: inDays(2), reason: 'Asthma review' });
    expect(r.errors).toBeUndefined();
    const appt = r.data!.requestAppointment;
    expect(appt).toMatchObject({ status: 'requested', start: inDays(2), requestedStart: inDays(2), reason: 'Asthma review', doctorName: 'Dr Amal Hassan', hospitalName: 'Nile General' });
    expect(new Date(appt.end).getTime() - new Date(appt.start).getTime()).toBe(30 * 60_000);
    expect(await titlesFor(w.docA.userId)).toEqual(['appointment: New appointment request']);

    // The desk at Nile General sees it, with the patient's name; another doctor doesn't.
    expect((await clinic(w.staff.token)).data!.clinicAppointments.map((a: { patientName: string }) => a.patientName)).toEqual(['Sara Ali']);
    expect((await clinic(w.docB.token)).data!.clinicAppointments).toEqual([]);

    const CONFIRM = `mutation($id: ID!, $i: ConfirmAppointmentInput) { confirmAppointment(id: $id, input: $i) { ${APPT} } }`;
    const noNote = await api.gql(CONFIRM, { id: appt.id, i: { start: inDays(3, 9) } }, { token: w.staff.token });
    expect(firstErrorCode(noNote)).toBe('BAD_USER_INPUT');
    const ok = await api.gql(CONFIRM, { id: appt.id, i: { start: inDays(3, 9), note: 'Dr Amal isn’t in on that day.' } }, { token: w.staff.token });
    expect(ok.data!.confirmAppointment).toMatchObject({ status: 'confirmed', start: inDays(3, 9), requestedStart: inDays(2), responseNote: 'Dr Amal isn’t in on that day.' });
    expect(await titlesFor(w.patient1.userId)).toEqual(['appointment: Appointment confirmed']);

    // It can't be marked done before it starts; once it has, it can.
    const done = `mutation($id: ID!) { recordAppointmentOutcome(id: $id, outcome: completed) { status } }`;
    expect(firstErrorCode(await api.gql(done, { id: appt.id }, { token: w.docA.token }))).toBe('CONFLICT');
    await db.update(appointments).set({ scheduledStart: new Date(Date.now() - 3600_000), scheduledEnd: new Date(Date.now() - 1800_000) }).where(eq(appointments.id, appt.id));
    expect((await api.gql(done, { id: appt.id }, { token: w.docA.token })).data!.recordAppointmentOutcome.status).toBe('completed');
    expect((await clinic(w.docA.token, true)).data!.clinicAppointments.map((a: { status: string }) => a.status)).toEqual(['completed']);

    const mine = await api.gql(`{ myAppointments { status } }`, {}, { token: w.patient1.token });
    expect(mine.data!.myAppointments).toEqual([{ status: 'completed' }]);
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it('a private-clinic request can be cancelled by the patient or declined by the doctor', async () => {
    const a = (await ask(w.patient1.token, { doctorId: w.doctorBId, start: inDays(5), reason: 'Palpitations' })).data!.requestAppointment;
    expect(a.hospitalName).toBeNull();
    // Hospital staff don't handle a doctor's private clinic.
    expect((await clinic(w.staff.token)).data!.clinicAppointments).toEqual([]);

    const cancelled = await api.gql(`mutation($id: ID!) { cancelMyAppointment(id: $id) { status cancelledByPatient } }`, { id: a.id }, { token: w.patient1.token });
    expect(cancelled.data!.cancelMyAppointment).toEqual({ status: 'cancelled', cancelledByPatient: true });
    expect(await titlesFor(w.docB.userId)).toContain('appointment: Appointment cancelled');

    const b = (await ask(w.patient1.token, { doctorId: w.doctorBId, start: inDays(6), reason: 'Palpitations' })).data!.requestAppointment;
    const DECLINE = `mutation($id: ID!, $n: String!) { declineAppointment(id: $id, note: $n) { status cancelledByPatient responseNote } }`;
    expect(firstErrorCode(await api.gql(DECLINE, { id: b.id, n: '  ' }, { token: w.docB.token }))).toBe('BAD_USER_INPUT');
    const declined = await api.gql(DECLINE, { id: b.id, n: 'Please see your GP first.' }, { token: w.docB.token });
    expect(declined.data!.declineAppointment).toEqual({ status: 'cancelled', cancelledByPatient: false, responseNote: 'Please see your GP first.' });
    expect(await titlesFor(w.patient1.userId)).toContain('appointment: Appointment request declined');
    expect(firstErrorCode(await api.gql(DECLINE, { id: b.id, n: 'Again' }, { token: w.docB.token }))).toBe('CONFLICT');
  });

  it('checks times, places, the request limit, ownership and roles', async () => {
    expect(firstErrorCode(await ask(w.patient1.token, { doctorId: w.doctorAId, start: new Date(Date.now() + 10 * 60_000).toISOString(), reason: 'Soon' }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await ask(w.patient1.token, { doctorId: w.doctorAId, start: inDays(400), reason: 'Later' }))).toBe('BAD_USER_INPUT');
    // Dr Amal doesn't work at the other hospital.
    expect(firstErrorCode(await ask(w.patient1.token, { doctorId: w.doctorAId, hospitalId: w.otherHospitalId, start: inDays(2), reason: 'x' }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await ask(w.patient1.token, { doctorId: w.hospitalId, start: inDays(2), reason: 'x' }))).toBe('NOT_FOUND');

    for (const day of [2, 3, 4]) expect((await ask(w.patient1.token, { doctorId: w.doctorAId, start: inDays(day), reason: 'Check-up' })).errors).toBeUndefined();
    const fourth = await ask(w.patient1.token, { doctorId: w.doctorAId, start: inDays(5), reason: 'Check-up' });
    expect(firstErrorCode(fourth)).toBe('CONFLICT');

    const [first] = (await api.gql(`{ myAppointments { id } }`, {}, { token: w.patient1.token })).data!.myAppointments;
    expect(firstErrorCode(await api.gql(`mutation($id: ID!) { cancelMyAppointment(id: $id) { id } }`, { id: first.id }, { token: w.patient2.token }))).toBe('NOT_FOUND');
    expect(firstErrorCode(await api.gql(`mutation($id: ID!) { declineAppointment(id: $id, note: "x") { id } }`, { id: first.id }, { token: w.docB.token }))).toBe('NOT_FOUND');
    expect(firstErrorCode(await clinic(w.pharm.token))).toBe('FORBIDDEN');
    expect(firstErrorCode(await ask(w.docA.token, { doctorId: w.doctorAId, start: inDays(2), reason: 'x' }))).toBe('FORBIDDEN');
  });
});

describe('medicine reminders', () => {
  const REMINDER = `id medicine strength dosage frequency times timeZone startsOn endsOn`;
  const SET = `mutation($i: SetReminderInput!) { setReminder(input: $i) { ${REMINDER} } }`;

  async function prescribe() {
    await api.gql(`mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id } }`, { i: { granteeType: 'doctor', granteeId: w.doctorBId, scopes: ['prescriptions'] } }, { token: w.patient1.token });
    const r = await api.gql(
      `mutation($i: CreatePrescriptionInput!) { createPrescription(input: $i) { prescription { id items { id genericName } } } }`,
      {
        i: {
          patientId: w.p1,
          items: [
            { medicationId: w.meds.paracetamol, dosage: '1 tablet', frequency: 'every 8 hours', quantity: 15, durationDays: 5 },
            { medicationId: w.meds.ibuprofen, dosage: '1 tablet', frequency: 'twice daily', quantity: 10 },
          ],
        },
      },
      { token: w.docB.token },
    );
    const rx = r.data!.createPrescription.prescription;
    return { id: rx.id as string, para: rx.items[0].id as string, ibu: rx.items[1].id as string };
  }

  it('sets times for a current medicine until the course ends, and changes them in place', async () => {
    const rx = await prescribe();
    const r = await api.gql(SET, { i: { prescriptionItemId: rx.para, times: ['20:00', '08:00', '08:00'], timeZone: 'Africa/Cairo' } }, { token: w.patient1.token });
    expect(r.errors).toBeUndefined();
    const rem = r.data!.setReminder;
    expect(rem).toMatchObject({ medicine: 'Paracetamol', strength: '500 mg', dosage: '1 tablet', frequency: 'every 8 hours', times: ['08:00', '20:00'], timeZone: 'Africa/Cairo' });
    // A 5-day course: today and the next 4 days.
    const days = (Date.parse(rem.endsOn) - Date.parse(rem.startsOn)) / 86_400_000;
    expect(days).toBe(4);

    const again = await api.gql(SET, { i: { prescriptionItemId: rx.para, times: ['09:00'], timeZone: 'Africa/Cairo' } }, { token: w.patient1.token });
    expect(again.data!.setReminder).toMatchObject({ id: rem.id, times: ['09:00'] });
    const open = await api.gql(SET, { i: { prescriptionItemId: rx.ibu, times: ['07:30'], timeZone: 'Africa/Cairo' } }, { token: w.patient1.token });
    expect(open.data!.setReminder.endsOn).toBeNull();

    const list = await api.gql(`{ myReminders { medicine times } }`, {}, { token: w.patient1.token });
    expect(list.data!.myReminders).toEqual([
      { medicine: 'Ibuprofen', times: ['07:30'] },
      { medicine: 'Paracetamol', times: ['09:00'] },
    ]);

    const stop = `mutation($id: ID!) { stopReminder(id: $id) }`;
    expect((await api.gql(stop, { id: rem.id }, { token: w.patient1.token })).data!.stopReminder).toBe(true);
    expect(firstErrorCode(await api.gql(stop, { id: rem.id }, { token: w.patient1.token }))).toBe('NOT_FOUND');
    expect((await api.gql(`{ myReminders { medicine } }`, {}, { token: w.patient1.token })).data!.myReminders).toEqual([{ medicine: 'Ibuprofen' }]);
  });

  it('rejects other patients’ medicines, bad times and zones, ended prescriptions and other roles', async () => {
    const rx = await prescribe();
    const set = (token: string, i: Record<string, unknown>) => api.gql(SET, { i: { prescriptionItemId: rx.para, times: ['08:00'], timeZone: 'Africa/Cairo', ...i } }, { token });
    expect(firstErrorCode(await set(w.patient2.token, {}))).toBe('NOT_FOUND');
    expect(firstErrorCode(await set(w.patient1.token, { times: ['8am'] }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await set(w.patient1.token, { times: [] }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await set(w.patient1.token, { times: ['01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00'] }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await set(w.patient1.token, { timeZone: 'Nowhere/Land' }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await set(w.docB.token, {}))).toBe('FORBIDDEN');
    await api.gql(`mutation($id: ID!) { cancelPrescription(id: $id, reason: "Wrong dose") { id } }`, { id: rx.id }, { token: w.docB.token });
    expect(firstErrorCode(await set(w.patient1.token, {}))).toBe('CONFLICT');
  });

  it('sends each due time once, skips stale ones, and ends with the course or the prescription', async () => {
    const rx = await prescribe();
    const made = (await api.gql(SET, { i: { prescriptionItemId: rx.para, times: ['08:00', '20:00'], timeZone: 'UTC' } }, { token: w.patient1.token })).data!.setReminder;
    const reset = (values: Partial<typeof medicationReminders.$inferInsert>) => db.update(medicationReminders).set(values).where(eq(medicationReminders.id, made.id));
    const today = new Date().toISOString().slice(0, 10);
    await reset({ startsOn: today, endsOn: null, lastSentFor: null });

    const at = (time: string, date = today) => new Date(`${date}T${time}:00Z`);
    expect(await sendDueReminders(at('07:59'))).toBe(0);
    expect(await sendDueReminders(at('08:10'))).toBe(1);
    expect(await sendDueReminders(at('08:20'))).toBe(0); // already sent
    expect(await titlesFor(w.patient1.userId)).toContain('reminder: Time for your Paracetamol');

    await reset({ lastSentFor: null });
    expect(await sendDueReminders(at('08:45'))).toBe(0); // more than 30 minutes late: skipped

    // The last day of the course is over: the reminder ends.
    await reset({ endsOn: today, lastSentFor: null });
    const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
    expect(await sendDueReminders(at('09:00', tomorrow))).toBe(0);
    expect((await api.gql(`{ myReminders { id } }`, {}, { token: w.patient1.token })).data!.myReminders).toEqual([]);

    // A cancelled prescription ends its reminders too.
    const other = (await api.gql(SET, { i: { prescriptionItemId: rx.ibu, times: ['08:00'], timeZone: 'UTC' } }, { token: w.patient1.token })).data!.setReminder;
    await api.gql(`mutation($id: ID!) { cancelPrescription(id: $id, reason: "Wrong dose") { id } }`, { id: rx.id }, { token: w.docB.token });
    await sendDueReminders();
    const [row] = await db.select().from(medicationReminders).where(eq(medicationReminders.id, other.id));
    expect(row!.stoppedAt).not.toBeNull();
  });

  it('finds the due time across midnight and within the course only', () => {
    const base = { times: ['23:50', '08:00'], timeZone: 'UTC', startsOn: '2026-03-01', endsOn: null, lastSentFor: null };
    expect(dueSlot(base, new Date('2026-03-02T00:05:00Z'))?.toISOString()).toBe('2026-03-01T23:50:00.000Z');
    expect(dueSlot({ ...base, startsOn: '2026-03-02' }, new Date('2026-03-02T00:05:00Z'))).toBeNull();
    expect(dueSlot({ ...base, endsOn: '2026-02-28' }, new Date('2026-03-01T08:05:00Z'))).toBeNull();
    expect(dueSlot({ ...base, lastSentFor: new Date('2026-03-01T08:00:00Z') }, new Date('2026-03-01T08:05:00Z'))).toBeNull();
  });
});
