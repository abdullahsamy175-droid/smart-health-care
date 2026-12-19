import { eq } from 'drizzle-orm';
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

describe('audit trail', () => {
  it('admins can search it, everything above is in the chain, and the chain is intact', async () => {
    await api.gql(`mutation { createHospital(input: { name: "Audit Hospital", licenseNumber: "H-AUD", governorate: "Cairo", city: "Cairo" }) { id } }`, {}, { token: w.admin.token });
    const r = await api.gql(`{ auditEvents(filter: { actorUserId: "${w.admin.userId}", action: "create" }) { action entityType details } }`, {}, { token: w.admin.token });
    expect(r.data!.auditEvents).toEqual([{ action: 'create', entityType: 'hospital', details: { name: 'Audit Hospital' } }]);
    expect(firstErrorCode(await api.gql(`{ auditEvents { id } }`, {}, { token: w.docA.token }))).toBe('FORBIDDEN');
    expect((await verifyAuditChain()).valid).toBe(true);
  });
});
