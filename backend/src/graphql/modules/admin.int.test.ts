import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/client.js';
import { users } from '../../db/schema/index.js';
import { testOutbox } from '../../services/auth/otpDelivery.js';
import { verifyAuditChain } from '../../services/audit/index.js';
import { buildWorld, type World } from '../../test/fixtures.js';
import { firstErrorCode, firstErrorReason, resetDatabase, startTestServer, type TestServer } from '../../test/helpers.js';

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
  testOutbox.length = 0;
  w = await buildWorld(api);
});

const CREATE_STAFF = `mutation($i: CreateStaffAccountInput!) { createStaffAccount(input: $i) { id email role status } }`;
const ACTIVATE = `mutation($e: String!, $c: String!, $p: String!) { activateAccount(email: $e, code: $c, password: $p) { accessToken user { role status permissions } } }`;

describe('organisations', () => {
  it('admins create hospitals, pharmacies, departments and medicines; others cannot', async () => {
    const h = await api.gql(
      `mutation { createHospital(input: { name: "Sinai Hospital", licenseNumber: "H-900", governorate: "South Sinai", city: "Tor" }) { id name departments { id } } }`,
      {},
      { token: w.admin.token },
    );
    expect(h.errors).toBeUndefined();
    const dep = await api.gql(`mutation($h: ID!) { createDepartment(hospitalId: $h, name: "Cardiology") { id name } }`, { h: h.data!.createHospital.id }, { token: w.admin.token });
    expect(dep.data!.createDepartment.name).toBe('Cardiology');

    const dup = await api.gql(
      `mutation { createHospital(input: { name: "Copy", licenseNumber: "H-900", governorate: "Cairo", city: "Cairo" }) { id } }`,
      {},
      { token: w.admin.token },
    );
    expect(firstErrorCode(dup)).toBe('CONFLICT');

    const byDoctor = await api.gql(
      `mutation { createPharmacy(input: { name: "X", licenseNumber: "P-9", governorate: "Cairo", city: "Cairo" }) { id } }`,
      {},
      { token: w.docA.token },
    );
    expect(firstErrorCode(byDoctor)).toBe('FORBIDDEN');

    const med = await api.gql(`mutation { createMedication(input: { genericName: "Metformin", form: "tablet", strength: "850 mg" }) { id genericName } }`, {}, { token: w.admin.token });
    expect(med.data!.createMedication.genericName).toBe('Metformin');
  });

  it('any signed-in user can browse the directory; anonymous users cannot', async () => {
    const r = await api.gql(`{ hospitals { name } pharmacies { name } doctors(filter: { hospitalId: "${w.hospitalId}" }) { fullName specialty hospitals { name } } medications(filter: { search: "pana" }) { genericName brandName } }`, {}, { token: w.patient1.token });
    expect(r.errors).toBeUndefined();
    expect(r.data!.hospitals.map((h: { name: string }) => h.name)).toEqual(['Delta Clinic', 'Nile General']);
    expect(r.data!.doctors).toEqual([{ fullName: 'Dr Amal Hassan', specialty: 'Internal Medicine', hospitals: [{ name: 'Nile General' }] }]);
    expect(r.data!.medications).toEqual([{ genericName: 'Paracetamol', brandName: 'Panadol' }]);
    expect(firstErrorCode(await api.gql(`{ hospitals { name } }`))).toBe('UNAUTHENTICATED');
  });
});

describe('staff accounts', () => {
  it('admin invites a doctor; the doctor sets their own password with the emailed code', async () => {
    const r = await api.gql(
      CREATE_STAFF,
      { i: { role: 'doctor', email: 'New.Doctor@Example.test', fullName: 'Dr New', specialty: 'Pediatrics', licenseNumber: 'D-777', hospitalIds: [w.hospitalId] } },
      { token: w.admin.token },
    );
    expect(r.errors).toBeUndefined();
    expect(r.data!.createStaffAccount).toMatchObject({ email: 'new.doctor@example.test', role: 'doctor', status: 'pending_verification' });

    const code = testOutbox.at(-1)!;
    expect(code.to).toBe('new.doctor@example.test');

    // The invitation can't be used through the patient flow, and a wrong code fails.
    const viaPatientFlow = await api.gql(`mutation($e: String!, $c: String!) { verifyEmail(email: $e, code: $c) { accessToken } }`, { e: code.to, c: code.code });
    expect(firstErrorCode(viaPatientFlow)).toBe('INVALID_CODE');
    const weak = await api.gql(ACTIVATE, { e: code.to, c: code.code, p: 'short' });
    expect(firstErrorCode(weak)).toBe('BAD_USER_INPUT');

    const ok = await api.gql(ACTIVATE, { e: code.to, c: code.code, p: 'my-own-secret-42' });
    expect(ok.errors).toBeUndefined();
    expect(ok.data!.activateAccount.user).toMatchObject({ role: 'doctor', status: 'active' });
    expect(ok.data!.activateAccount.user.permissions).toContain('prescription:create');

    const login = await api.gql(`mutation { login(email: "new.doctor@example.test", password: "my-own-secret-42") { accessToken } }`);
    expect(login.errors).toBeUndefined();
    const doctors = await api.gql(`{ doctors(filter: { search: "new" }) { fullName hospitals { name } } }`, {}, { token: w.patient1.token });
    expect(doctors.data!.doctors).toEqual([{ fullName: 'Dr New', hospitals: [{ name: 'Nile General' }] }]);
  });

  it('validates role-specific fields and refuses duplicates', async () => {
    const missing = await api.gql(CREATE_STAFF, { i: { role: 'pharmacist', email: 'p@example.test', fullName: 'P' } }, { token: w.admin.token });
    expect(firstErrorCode(missing)).toBe('BAD_USER_INPUT');
    expect(missing.errors![0]!.extensions!.field).toBe('pharmacyId');

    const dupEmail = await api.gql(
      CREATE_STAFF,
      { i: { role: 'hospital_staff', email: w.staff.email.toUpperCase(), fullName: 'Copy', hospitalId: w.hospitalId } },
      { token: w.admin.token },
    );
    expect(firstErrorCode(dupEmail)).toBe('CONFLICT');

    const notAdmin = await api.gql(CREATE_STAFF, { i: { role: 'admin', email: 'x@example.test', fullName: 'X' } }, { token: w.docA.token });
    expect(firstErrorCode(notAdmin)).toBe('FORBIDDEN');
  });

  it('suspending a user signs them out immediately; admins cannot suspend themselves', async () => {
    const r = await api.gql(`mutation($u: ID!) { setUserStatus(userId: $u, status: suspended) { status } }`, { u: w.docB.userId }, { token: w.admin.token });
    expect(r.data!.setUserStatus.status).toBe('suspended');
    const me = await api.gql(`{ me { id } }`, {}, { token: w.docB.token });
    expect(firstErrorReason(me)).toBe('ACCOUNT_DISABLED');

    const self = await api.gql(`mutation($u: ID!) { setUserStatus(userId: $u, status: suspended) { status } }`, { u: w.admin.userId }, { token: w.admin.token });
    expect(firstErrorCode(self)).toBe('CONFLICT');

    const list = await api.gql(`{ users(filter: { status: suspended }) { email } }`, {}, { token: w.admin.token });
    expect(list.data!.users).toEqual([{ email: w.docB.email }]);
  });

  it('changePassword checks the current password and signs out other sessions', async () => {
    const second = await api.gql(`mutation($e: String!) { login(email: $e, password: "synthetic-pass-123") { accessToken } }`, { e: w.docA.email });
    const wrong = await api.gql(`mutation { changePassword(currentPassword: "nope", newPassword: "another-pass-77") }`, {}, { token: w.docA.token });
    expect(firstErrorCode(wrong)).toBe('INVALID_CREDENTIALS');
    const ok = await api.gql(`mutation { changePassword(currentPassword: "synthetic-pass-123", newPassword: "another-pass-77") }`, {}, { token: w.docA.token });
    expect(ok.data!.changePassword).toBe(true);
    expect((await api.gql(`{ me { id } }`, {}, { token: w.docA.token })).errors).toBeUndefined(); // this session stays
    expect(firstErrorReason(await api.gql(`{ me { id } }`, {}, { token: second.data!.login.accessToken }))).toBe('SESSION_REVOKED');
    const [u] = await db.select().from(users).where(eq(users.id, w.docA.userId));
    expect(u!.passwordHash).not.toContain('another-pass-77');
  });
});

describe('accounts and hospital membership', () => {
  const STATUS = `mutation($u: ID!, $s: SettableAccountStatus!) { setUserStatus(userId: $u, status: $s) { status } }`;
  const LOGIN = `mutation($e: String!) { login(email: $e, password: "synthetic-pass-123") { accessToken } }`;

  it('a suspended account can be reactivated; a never-activated one cannot be forced active', async () => {
    await api.gql(STATUS, { u: w.docB.userId, s: 'suspended' }, { token: w.admin.token });
    expect(firstErrorCode(await api.gql(LOGIN, { e: w.docB.email }))).toBeDefined();
    expect((await api.gql(STATUS, { u: w.docB.userId, s: 'active' }, { token: w.admin.token })).data!.setUserStatus.status).toBe('active');
    expect((await api.gql(LOGIN, { e: w.docB.email })).errors).toBeUndefined();

    const invited = await api.gql(CREATE_STAFF, { i: { role: 'pharmacist', email: 'new.pharm@example.test', fullName: 'New Pharmacist', pharmacyId: w.pharmacyId } }, { token: w.admin.token });
    const forced = await api.gql(STATUS, { u: invited.data!.createStaffAccount.id, s: 'active' }, { token: w.admin.token });
    expect(firstErrorCode(forced)).toBe('CONFLICT');
    expect(firstErrorCode(await api.gql(STATUS, { u: '00000000-0000-4000-8000-000000000000', s: 'suspended' }, { token: w.admin.token }))).toBe('NOT_FOUND');
    expect(firstErrorCode(await api.gql(STATUS, { u: w.patient1.userId, s: 'suspended' }, { token: w.docA.token }))).toBe('FORBIDDEN');
  });

  it('adding a doctor to a hospital gives them that hospital’s consents at once; removing takes them away', async () => {
    const share = await api.gql(`mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id } }`, { i: { granteeType: 'hospital', granteeId: w.hospitalId, scopes: ['diagnoses'] } }, { token: w.patient1.token });
    expect(share.errors).toBeUndefined();
    const READ = `query($p: ID!) { patientRecord(patientId: $p) { accessibleSections } }`;
    expect((await api.gql(READ, { p: w.p1 }, { token: w.docB.token })).data!.patientRecord.accessibleSections).toEqual([]);

    const MEMBER = (op: string) => `mutation($d: ID!, $h: ID!) { ${op}(doctorId: $d, hospitalId: $h) }`;
    expect((await api.gql(MEMBER('addDoctorToHospital'), { d: w.doctorBId, h: w.hospitalId }, { token: w.admin.token })).data!.addDoctorToHospital).toBe(true);
    // Same token: the profile is read on every request, so the change applies immediately.
    expect((await api.gql(READ, { p: w.p1 }, { token: w.docB.token })).data!.patientRecord.accessibleSections).toEqual(['diagnoses']);
    expect((await api.gql(MEMBER('addDoctorToHospital'), { d: w.doctorBId, h: w.hospitalId }, { token: w.admin.token })).data!.addDoctorToHospital).toBe(true); // idempotent

    expect((await api.gql(MEMBER('removeDoctorFromHospital'), { d: w.doctorBId, h: w.hospitalId }, { token: w.admin.token })).data!.removeDoctorFromHospital).toBe(true);
    expect((await api.gql(READ, { p: w.p1 }, { token: w.docB.token })).data!.patientRecord.accessibleSections).toEqual([]);
    expect((await api.gql(MEMBER('removeDoctorFromHospital'), { d: w.doctorBId, h: w.hospitalId }, { token: w.admin.token })).data!.removeDoctorFromHospital).toBe(false);

    expect(firstErrorCode(await api.gql(MEMBER('addDoctorToHospital'), { d: '00000000-0000-4000-8000-000000000000', h: w.hospitalId }, { token: w.admin.token }))).toBe('NOT_FOUND');
    expect(firstErrorCode(await api.gql(MEMBER('addDoctorToHospital'), { d: w.doctorBId, h: '00000000-0000-4000-8000-000000000000' }, { token: w.admin.token }))).toBe('NOT_FOUND');
    expect(firstErrorCode(await api.gql(MEMBER('addDoctorToHospital'), { d: w.doctorBId, h: w.hospitalId }, { token: w.docA.token }))).toBe('FORBIDDEN');
    const changes = await api.gql(`{ auditEvents(filter: { action: "update" }) { entityType details } }`, {}, { token: w.admin.token });
    expect(changes.data!.auditEvents.filter((e: { entityType: string }) => e.entityType === 'doctor').map((e: { details: { event: string } }) => e.details.event)).toEqual(['hospital_removed', 'hospital_added', 'hospital_added']);
  });

  it('user search matches name or email, and treats % and _ literally', async () => {
    const find = async (search: string, extra = '') =>
      (await api.gql(`query($s: String) { users(filter: { search: $s ${extra} }) { fullName } }`, { s: search }, { token: w.admin.token })).data!.users.map((u: { fullName: string }) => u.fullName);
    expect(await find('amal')).toEqual(['Dr Amal Hassan']);
    expect(await find('MONA.RECORDS')).toEqual(['Mona Records']); // email, any case
    expect(await find('%')).toEqual([]);
    expect(await find('_')).toEqual([]);
    expect(await find('', ', role: patient')).toEqual(['Sara Ali', 'Youssef Adel']);
    expect(await find('', ', role: doctor, limit: 1')).toEqual(['Dr Amal Hassan']);
    expect(await find('', ', role: doctor, limit: 1, offset: 1')).toEqual(['Dr Karim Fathy']);
  });
});

describe('audit trail', () => {
  it('admins can search it, everything above is in the chain, and the chain is intact', async () => {
    await api.gql(`mutation { createHospital(input: { name: "Audit Hospital", licenseNumber: "H-AUD", governorate: "Cairo", city: "Cairo" }) { id } }`, {}, { token: w.admin.token });
    const r = await api.gql(`{ auditEvents(filter: { actorUserId: "${w.admin.userId}", action: "create" }) { action entityType details } }`, {}, { token: w.admin.token });
    expect(r.data!.auditEvents).toEqual([{ action: 'create', entityType: 'hospital', details: { name: 'Audit Hospital' } }]);
    expect(firstErrorCode(await api.gql(`{ auditEvents { id } }`, {}, { token: w.docA.token }))).toBe('FORBIDDEN');
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it('filters by patient and by time window, and rejects a malformed date', async () => {
    await api.gql(`mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id } }`, { i: { granteeType: 'doctor', granteeId: w.doctorAId, scopes: ['diagnoses'] } }, { token: w.patient1.token });
    const byPatient = await api.gql(`query($p: ID!) { auditEvents(filter: { patientId: $p }) { action } }`, { p: w.p1 }, { token: w.admin.token });
    expect(byPatient.data!.auditEvents).toEqual([{ action: 'consent_granted' }]);
    const future = await api.gql(`{ auditEvents(filter: { from: "2999-01-01T00:00:00Z" }) { id } }`, {}, { token: w.admin.token });
    expect(future.data!.auditEvents).toEqual([]);
    const past = await api.gql(`{ auditEvents(filter: { to: "2000-01-01T00:00:00Z" }) { id } }`, {}, { token: w.admin.token });
    expect(past.data!.auditEvents).toEqual([]);
    const bad = await api.gql(`{ auditEvents(filter: { from: "next tuesday" }) { id } }`, {}, { token: w.admin.token });
    expect(bad.errors?.[0]?.message).toMatch(/ISO-8601/);
    const badVar = await api.gql(`query($f: DateTime) { auditEvents(filter: { from: $f }) { id } }`, { f: 'yesterday' }, { token: w.admin.token });
    expect(badVar.errors?.[0]?.message).toMatch(/ISO-8601/);
  });
});

describe('notifications', () => {
  it('a user marks only their own notifications read', async () => {
    await api.gql(`mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id } }`, { i: { granteeType: 'doctor', granteeId: w.doctorAId, scopes: ['diagnoses'] } }, { token: w.patient1.token });
    await api.gql(`mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id } }`, { i: { granteeType: 'doctor', granteeId: w.doctorBId, scopes: ['diagnoses'] } }, { token: w.patient1.token });
    const LIST = `{ myNotifications { id readAt } }`;
    const [mine] = (await api.gql(LIST, {}, { token: w.docA.token })).data!.myNotifications as Array<{ id: string; readAt: string | null }>;
    const [theirs] = (await api.gql(LIST, {}, { token: w.docB.token })).data!.myNotifications as Array<{ id: string }>;
    expect(mine!.readAt).toBeNull();

    const MARK = `mutation($ids: [ID!]!) { markNotificationsRead(ids: $ids) }`;
    expect((await api.gql(MARK, { ids: [mine!.id, theirs!.id] }, { token: w.docA.token })).data!.markNotificationsRead).toBe(1);
    expect((await api.gql(MARK, { ids: [mine!.id] }, { token: w.docA.token })).data!.markNotificationsRead).toBe(0); // already read
    expect((await api.gql(MARK, { ids: [] }, { token: w.docA.token })).data!.markNotificationsRead).toBe(0);
    expect((await api.gql(LIST, {}, { token: w.docA.token })).data!.myNotifications[0].readAt).not.toBeNull();
    expect((await api.gql(LIST, {}, { token: w.docB.token })).data!.myNotifications[0].readAt).toBeNull();
    const unread = await api.gql(`{ myNotifications(unreadOnly: true) { id } }`, {}, { token: w.docA.token });
    expect(unread.data!.myNotifications).toEqual([]);
  });
});

describe('admin console views', () => {
  const STAFF = `query($f: StaffFilter) { staffAccounts(filter: $f) { fullName role status specialty jobTitle licenseNumber doctorId hospitals { name } pharmacy { name } } }`;

  it('lists staff with where they work, never patients, and filters them', async () => {
    const all = await api.gql(STAFF, {}, { token: w.admin.token });
    expect(all.errors).toBeUndefined();
    const byName = Object.fromEntries(all.data!.staffAccounts.map((s: { fullName: string }) => [s.fullName, s]));
    expect(Object.keys(byName)).toEqual(['Admin User', 'Dr Amal Hassan', 'Dr Karim Fathy', 'Mona Records', 'Omar Pharmacist']);
    expect(byName['Dr Amal Hassan']).toMatchObject({ role: 'doctor', specialty: 'Internal Medicine', licenseNumber: 'D-001', hospitals: [{ name: 'Nile General' }], pharmacy: null });
    expect(byName['Dr Karim Fathy'].hospitals).toEqual([]);
    expect(byName['Mona Records']).toMatchObject({ role: 'hospital_staff', jobTitle: 'Records', hospitals: [{ name: 'Nile General' }], doctorId: null });
    expect(byName['Omar Pharmacist']).toMatchObject({ role: 'pharmacist', pharmacy: { name: 'Lotus Pharmacy' }, hospitals: [] });

    const doctors = await api.gql(STAFF, { f: { role: 'doctor', search: 'karim' } }, { token: w.admin.token });
    expect(doctors.data!.staffAccounts.map((s: { fullName: string }) => s.fullName)).toEqual(['Dr Karim Fathy']);
    expect(firstErrorCode(await api.gql(STAFF, {}, { token: w.staff.token }))).toBe('FORBIDDEN');
  });

  it('resends an invitation only while it is waiting, and audits it', async () => {
    const r = await api.gql(CREATE_STAFF, { i: { role: 'pharmacist', email: 'new.pharm@example.test', fullName: 'New Pharmacist', pharmacyId: w.pharmacyId } }, { token: w.admin.token });
    const id = r.data!.createStaffAccount.id;
    const RESEND = `mutation($u: ID!) { resendStaffInvitation(userId: $u) }`;
    // The first code was just sent, so a second one must wait.
    expect(firstErrorCode(await api.gql(RESEND, { u: id }, { token: w.admin.token }))).toBe('RATE_LIMITED');
    await db.execute(sql`update one_time_codes set created_at = now() - interval '5 minutes' where user_id = ${id}`);
    const before = testOutbox.length;
    expect((await api.gql(RESEND, { u: id }, { token: w.admin.token })).data!.resendStaffInvitation).toBe(true);
    expect(testOutbox.length).toBe(before + 1);
    expect(testOutbox.at(-1)!.to).toBe('new.pharm@example.test');
    const events = await api.gql(`query($u: ID!) { auditEvents(filter: { actorUserId: $u, action: "update" }) { entityId actorName details } }`, { u: w.admin.userId }, { token: w.admin.token });
    expect(events.data!.auditEvents[0]).toEqual({ entityId: id, actorName: 'Admin User', details: { event: 'invitation_resent' } });

    expect(firstErrorCode(await api.gql(RESEND, { u: w.docA.userId }, { token: w.admin.token }))).toBe('CONFLICT');
    expect(firstErrorCode(await api.gql(RESEND, { u: w.patient1.userId }, { token: w.admin.token }))).toBe('NOT_FOUND');
    expect(firstErrorCode(await api.gql(RESEND, { u: id }, { token: w.docA.token }))).toBe('FORBIDDEN');
  });

  it('shows who used emergency access, and who reviewed it with what notes', async () => {
    await api.gql(`mutation($p: ID!) { breakGlass(patientId: $p, reason: "Unconscious patient brought to the emergency room", durationMinutes: 30) { id } }`, { p: w.p2 }, { token: w.docB.token });
    const Q = `{ breakGlassAccesses(unreviewedOnly: false) { id doctorUserId doctorName outcome reviewNotes reviewedByName reviewedAt } }`;
    const [open] = (await api.gql(Q, {}, { token: w.admin.token })).data!.breakGlassAccesses;
    expect(open).toMatchObject({ doctorUserId: w.docB.userId, doctorName: 'Dr Karim Fathy', outcome: null, reviewNotes: null, reviewedByName: null, reviewedAt: null });
    await api.gql(`mutation($id: ID!) { reviewBreakGlass(id: $id, outcome: not_justified, notes: "Patient was conscious and could have been asked.") { id } }`, { id: open.id }, { token: w.admin.token });
    const [done] = (await api.gql(Q, {}, { token: w.admin.token })).data!.breakGlassAccesses;
    expect(done).toMatchObject({ outcome: 'not_justified', reviewNotes: 'Patient was conscious and could have been asked.', reviewedByName: 'Admin User' });
  });
});

