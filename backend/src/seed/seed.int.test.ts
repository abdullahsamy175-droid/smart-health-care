import { eq, isNull, ne } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/client.js';
import { auditLogs, breakGlassAccesses, consents, files, notifications, patients, prescriptions, users } from '../db/schema/index.js';
import { verifyAuditChain } from '../services/audit/index.js';
import { bootstrapAdmin } from '../services/admin/bootstrap.js';
import { firstErrorCode, resetDatabase, startTestServer, type TestServer } from '../test/helpers.js';
import { DEMO_PASSWORD, SeedRefusedError, demoNationalId, seedDemo } from './demo.js';
import { isValidNationalId, parseNationalId } from '../services/crypto/nationalId.js';
import { seedTestPatients, testPatients, TEST_PATIENT_COUNT } from './testPatients.js';

let api: TestServer;
beforeAll(async () => {
  api = await startTestServer();
});
afterAll(async () => {
  await api.close();
});
beforeEach(async () => {
  await resetDatabase();
});

const LOGIN = `mutation($e: String!, $p: String!) { login(email: $e, password: $p) { accessToken user { role } } }`;
const ACTIVATE = `mutation($e: String!, $c: String!, $p: String!) { activateAccount(email: $e, code: $c, password: $p) { accessToken user { role } } }`;
async function token(email: string, password = DEMO_PASSWORD) {
  const r = await api.gql(LOGIN, { e: email, p: password });
  if (!r.data) throw new Error(`login failed for ${email}: ${JSON.stringify(r.errors)}`);
  return r.data.login.accessToken as string;
}

describe('first admin (npm run admin:create)', () => {
  it('creates a pending admin who sets their own password with the one-time code', async () => {
    const r = await bootstrapAdmin({ email: ' Root@Clinic.Example ', fullName: 'First Admin' });
    expect(r).toMatchObject({ email: 'root@clinic.example', reissued: false });
    expect(r.code).toMatch(/^\d{6}$/);
    const [u] = await db.select().from(users).where(eq(users.id, r.userId));
    expect(u).toMatchObject({ role: 'admin', status: 'pending_verification' });

    // Nobody knows the password yet, so sign-in fails until activation.
    expect(firstErrorCode(await api.gql(LOGIN, { e: r.email, p: 'anything-123' }))).toBeDefined();
    const act = await api.gql(ACTIVATE, { e: r.email, c: r.code, p: 'my-own-secret-42' });
    expect(act.errors).toBeUndefined();
    expect(act.data!.activateAccount.user.role).toBe('admin');
    expect((await api.gql(LOGIN, { e: r.email, p: 'my-own-secret-42' })).data!.login.user.role).toBe('admin');

    // Only the first admin: once one is active, the command refuses.
    await expect(bootstrapAdmin({ email: 'second@clinic.example', fullName: 'Second' })).rejects.toMatchObject({ extensions: { code: 'CONFLICT' } });
    const [created] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, r.userId));
    expect(created).toMatchObject({ action: 'create', actorUserId: null, details: { event: 'bootstrap_admin_created', role: 'admin' } });
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it('re-running for a pending admin issues a new code and retires the old one', async () => {
    const first = await bootstrapAdmin({ email: 'root@clinic.example', fullName: 'First Admin' });
    const again = await bootstrapAdmin({ email: 'root@clinic.example', fullName: 'First Admin' });
    expect(again).toMatchObject({ userId: first.userId, reissued: true });
    if (first.code !== again.code) {
      expect(firstErrorCode(await api.gql(ACTIVATE, { e: 'root@clinic.example', c: first.code, p: 'my-own-secret-42' }))).toBeDefined();
    }
    expect((await api.gql(ACTIVATE, { e: 'root@clinic.example', c: again.code, p: 'my-own-secret-42' })).errors).toBeUndefined();
  });

  it('rejects bad input and emails that belong to someone else', async () => {
    await expect(bootstrapAdmin({ email: 'not-an-email', fullName: 'X' })).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    await expect(bootstrapAdmin({ email: 'a@b.example', fullName: '' })).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    await db.insert(users).values({ email: 'taken@b.example', passwordHash: 'x', fullName: 'Patient', role: 'patient', status: 'active' });
    await expect(bootstrapAdmin({ email: 'taken@b.example', fullName: 'X' })).rejects.toMatchObject({ extensions: { code: 'CONFLICT' } });
  });
});

describe('demo seed (npm run db:seed)', () => {
  it('generates format-valid synthetic National IDs', () => {
    expect(isValidNationalId(demoNationalId('1990-03-14', '01', 1, 'female'))).toBe(true);
    expect(isValidNationalId(demoNationalId('2001-09-17', '21', 6, 'male'))).toBe(true);
  });

  it('builds a consistent world through the real services', { timeout: 120_000 }, async () => {
    const summary = await seedDemo();
    expect(summary.accounts).toHaveLength(18); // admin, 5 doctors, 3 hospital staff, 2 pharmacists, 7 patients
    expect(new Set(summary.accounts.map((a) => a.role))).toEqual(new Set(['admin', 'doctor', 'hospital_staff', 'pharmacist', 'patient']));

    // The whole history is in an intact audit chain.
    const chain = await verifyAuditChain();
    expect(chain.valid).toBe(true);
    expect(chain.checkedRows).toBeGreaterThan(100);

    // Every account signs in with the demo password and is active.
    for (const a of summary.accounts) {
      const r = await api.gql(LOGIN, { e: a.email, p: DEMO_PASSWORD });
      expect(r.errors, a.email).toBeUndefined();
      expect(r.data!.login.user.role).toBe(a.role);
    }

    // Sara sees her own record, with the allergy that matters for prescribing.
    const sara = await api.gql(`{ myRecord { demographics { firstName governorate } allergies { allergen severity } chronicConditions { conditionName } prescriptions { status } } myConsents { granteeName status } }`, {}, { token: await token('sara.ali@demo.test') });
    expect(sara.errors).toBeUndefined();
    expect(sara.data!.myRecord.demographics).toEqual({ firstName: 'Sara', governorate: 'Cairo' });
    expect(sara.data!.myRecord.allergies).toContainEqual({ allergen: 'Amoxicillin', severity: 'severe' });
    expect(sara.data!.myRecord.prescriptions.map((p: { status: string }) => p.status).sort()).toEqual(['dispensed', 'issued']);

    // Prescription codes behave as described in the summary.
    const pharm = await token('omar.pharm@demo.test');
    const LOOKUP = `query($c: String!) { prescriptionByCode(code: $c) { signatureValid allergyAlerts { medication } prescription { status } } }`;
    const statuses = [];
    for (const { code } of summary.prescriptionCodes) {
      const r = await api.gql(LOOKUP, { c: code }, { token: pharm });
      expect(r.errors, code).toBeUndefined();
      expect(r.data!.prescriptionByCode.signatureValid).toBe(true);
      statuses.push(r.data!.prescriptionByCode.prescription.status);
    }
    expect(statuses).toEqual(['issued', 'partially_dispensed', 'issued', 'issued', 'cancelled']);
    const ali = await api.gql(LOOKUP, { c: summary.prescriptionCodes[3]!.code }, { token: pharm });
    expect(ali.data!.prescriptionByCode.allergyAlerts).toEqual([{ medication: 'Acetylsalicylic acid' }]);
    expect(await db.$count(auditLogs, eq(auditLogs.action, 'interaction_override'))).toBe(1);

    // Hoda's self-registration was linked to the record the hospital desk created.
    const hoda = await db.select().from(patients).where(eq(patients.firstName, 'Hoda'));
    expect(hoda).toHaveLength(1);
    expect(hoda[0]!.userId).not.toBeNull();
    expect(await db.$count(patients)).toBe(8);
    expect((await db.select().from(patients).where(eq(patients.firstName, 'Ali')))[0]!.userId).toBeNull();

    // Dr Nour's emergency access was reviewed; Dr Karim's (after Fatma revoked his consent) waits for review.
    const bgs = await db.select().from(breakGlassAccesses);
    expect(bgs.map((b) => b.reviewOutcome?.split(':')[0] ?? null).sort()).toEqual(['justified', null]);
    // One staff invitation has not been activated yet.
    expect((await db.select().from(users).where(eq(users.email, 'dr.hany@demo.test')))[0]!.status).toBe('pending_verification');
    expect(await db.$count(consents, eq(consents.status, 'revoked'))).toBe(1);

    // Phase 4: Sara's emergency card opens without signing in; appointments and a reminder are waiting.
    const saraToken = await token('sara.ali@demo.test');
    const card = await api.gql(`{ myEmergencyCard { token shows } myReminders { medicine times } myAppointments { status doctorName } }`, {}, { token: saraToken });
    expect(card.errors).toBeUndefined();
    expect(card.data!.myEmergencyCard.shows).toHaveLength(5);
    expect(card.data!.myReminders).toEqual([{ medicine: 'Paracetamol', times: ['06:00', '14:00', '22:00'] }]);
    expect(card.data!.myAppointments).toEqual([{ status: 'requested', doctorName: 'Dr Karim Fathy' }]);
    const scan = await api.gql(`query($t: String!) { emergencyCard(token: $t) { firstName bloodType allergies { name } } }`, { t: card.data!.myEmergencyCard.token });
    expect(scan.data!.emergencyCard).toEqual({ firstName: 'Sara', bloodType: null, allergies: [{ name: 'Amoxicillin' }, { name: 'House dust mite' }] });
    const desk = await api.gql(`{ clinicAppointments { patientName status } }`, {}, { token: await token('mona.records@demo.test') });
    expect(desk.data!.clinicAppointments.map((a: { patientName: string; status: string }) => `${a.patientName}: ${a.status}`).sort()).toEqual(['Mahmoud Ibrahim: confirmed', 'Sara Ali: requested']);
    const tarek = await api.gql(`{ clinicAppointments { patientName status responseNote } }`, {}, { token: await token('dr.tarek@demo.test') });
    expect(tarek.data!.clinicAppointments).toEqual([{ patientName: 'Youssef Adel', status: 'confirmed', responseNote: expect.stringContaining('17:30') }]);

    // The lab PDF is stored, intact and downloadable by its patient.
    const [f] = await db.select().from(files);
    const res = await fetch(`${api.url.replace(/\/graphql$/, '')}/api/files/${f!.id}`, { headers: { authorization: `Bearer ${await token('youssef.adel@demo.test')}` } });
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');

    // Cancelled prescriptions stay cancelled; nothing is deleted.
    expect(await db.$count(prescriptions)).toBe(8); // Sara 2, Youssef 1, Mariam 2 (one cancelled), Mahmoud 1, Fatma 1, Ali 1
  });

  it('refuses a database that already has data', { timeout: 120_000 }, async () => {
    await bootstrapAdmin({ email: 'root@clinic.example', fullName: 'Real Admin' });
    await expect(seedDemo()).rejects.toBeInstanceOf(SeedRefusedError);
    expect(await db.$count(users)).toBe(1);
  });
});

describe('test patients (npm run db:seed:patients)', () => {
  // The demo seed's patients, from docs/SEED.md.
  const DEMO_IDS = ['29003140190127', '28507022190217', '29811200290327', '25801091290417', '27205300190527', '30109172190617', '26612050190717', '28004220290827'];

  it('makes 100 different, valid, synthetic National IDs that match each person', () => {
    const list = testPatients();
    expect(list).toHaveLength(TEST_PATIENT_COUNT);
    expect(new Set(list.map((p) => p.nationalId)).size).toBe(100);
    expect(new Set(list.map((p) => p.email)).size).toBe(100);
    for (const p of list) {
      expect(isValidNationalId(p.nationalId), p.nationalId).toBe(true);
      const info = parseNationalId(p.nationalId);
      expect(info.birthDate).toBe(p.birthDate);
      expect(info.gender).toBe(p.gender);
      expect(p.nationalId.slice(9, 10)).toBe('9'); // 9xx sequence, as in the demo seed
      expect(p.nationalId.endsWith('7')).toBe(true);
      expect(DEMO_IDS).not.toContain(p.nationalId);
    }
    expect(testPatients().map((p) => p.nationalId)).toEqual(list.map((p) => p.nationalId)); // same every run
  });

  it('refuses without the demo world', async () => {
    await expect(seedTestPatients(2)).rejects.toBeInstanceOf(SeedRefusedError);
    expect(await db.$count(users)).toBe(0);
  });

  it('adds the patients to the demo world, signed in and searchable, and a second run adds nothing', async () => {
    await seedDemo();
    const before = new Date();
    const first = await seedTestPatients(7);
    expect(first).toMatchObject({ created: 7, skipped: 0 });
    expect(await seedTestPatients(7)).toMatchObject({ created: 0, skipped: 7 });

    // Patient 7 shares with Nile Valley: Dr Amal recorded a visit, a diagnosis and a prescription.
    const p7 = first.patients[6]!;
    expect(p7).toMatchObject({ sharesWithNile: true, email: 'patient007@demo.test' });
    const me = await api.gql(`{ myRecord { demographics { firstName bloodType phone } diagnoses { description } prescriptions { status } } }`, {}, { token: await token(p7.email) });
    expect(me.data!.myRecord.demographics).toMatchObject({ firstName: p7.firstName, phone: '01000001007' });
    expect(me.data!.myRecord.demographics.bloodType).not.toBe('unknown');
    expect(me.data!.myRecord.diagnoses.map((d: { description: string }) => d.description)).toEqual([p7.condition!.name]);
    expect(me.data!.myRecord.prescriptions).toHaveLength(1);

    // A doctor finds any of them by National ID; the search is exact.
    const karim = await token('dr.karim@demo.test');
    const found = await api.gql(`query($n: String!) { findPatient(nationalId: $n) { found hasAccount } }`, { n: first.patients[1]!.nationalId }, { token: karim });
    expect(found.data!.findPatient).toEqual({ found: true, hasAccount: true });

    // Staff aren't flooded with share notifications; patients keep theirs.
    const unread = await db.select().from(notifications).where(isNull(notifications.readAt));
    const staff = new Set((await db.select({ id: users.id }).from(users).where(ne(users.role, 'patient'))).map((u) => u.id));
    expect(unread.filter((n) => staff.has(n.userId) && n.createdAt >= before)).toHaveLength(0);
    expect(unread.some((n) => !staff.has(n.userId) && n.createdAt >= before)).toBe(true);

    expect((await verifyAuditChain()).valid).toBe(true);
  }, 120_000);
});
