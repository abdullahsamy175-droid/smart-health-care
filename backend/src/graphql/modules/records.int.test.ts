import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/client.js';
import { auditLogs, consents } from '../../db/schema/index.js';
import { verifyAuditChain } from '../../services/audit/index.js';
import { buildWorld, syntheticNid, type World } from '../../test/fixtures.js';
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
  w = await buildWorld(api);
});

const RECORD = `query($p: ID!) { patientRecord(patientId: $p) {
  accessibleSections
  demographics { firstName nationalIdMasked hasAccount }
  diagnoses { id } prescriptions { id } encounters { id } labReports { id } allergies { id }
} }`;
const INTAKE = `mutation($i: IntakeInput!) { registerPatientAtIntake(input: $i) { patientId firstName nationalIdMasked dateOfBirth gender hasAccount } }`;
const GRANT = `mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id granteeName scopes status grantedByPatient } }`;
const errorsByPath = (r: { errors?: Array<{ path?: unknown; extensions?: Record<string, unknown> }> }) =>
  Object.fromEntries((r.errors ?? []).map((e) => [(e as { path: string[] }).path.at(-1), e.extensions?.reason]));

describe('finding and registering patients', () => {
  it('findPatient is exact, audited, and shows nothing without consent', async () => {
    const none = await api.gql(`query($n: String!) { findPatient(nationalId: $n) { found patientId } }`, { n: syntheticNid(99) }, { token: w.staff.token });
    expect(none.data!.findPatient).toEqual({ found: false, patientId: null });

    const hit = await api.gql(
      `query($n: String!) { findPatient(nationalId: $n) { found patientId hasAccount accessibleSections demographics { firstName } } }`,
      { n: syntheticNid(1, 'female').replace(/(\d{4})/, '$1 ') }, // spaces are accepted
      { token: w.staff.token },
    );
    expect(hit.data!.findPatient).toEqual({ found: true, patientId: w.p1, hasAccount: true, accessibleSections: [], demographics: null });

    const bad = await api.gql(`{ findPatient(nationalId: "123") { found } }`, {}, { token: w.staff.token });
    expect(firstErrorCode(bad)).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await api.gql(`{ findPatient(nationalId: "${syntheticNid(1, 'female')}") { found } }`, {}, { token: w.patient2.token }))).toBe('FORBIDDEN');

    const searches = await db.select().from(auditLogs).where(eq(auditLogs.entityType, 'patient_search')).orderBy(asc(auditLogs.id));
    expect(searches.map((s) => s.details)).toEqual([{ found: false }, { found: true }]);
    expect(searches[1]!.patientId).toBe(w.p1);
    for (const s of searches) expect(JSON.stringify(s)).not.toContain(syntheticNid(1, 'female'));
  });

  it('hospital intake creates the patient with an attested consent to the hospital, capped to each role', async () => {
    const r = await api.gql(INTAKE, { i: { nationalId: syntheticNid(50), firstName: 'Hany', lastName: 'Salem', consentAttested: true } }, { token: w.staff.token });
    expect(r.errors).toBeUndefined();
    const p = r.data!.registerPatientAtIntake;
    expect(p).toMatchObject({ firstName: 'Hany', dateOfBirth: '1990-01-01', gender: 'male', hasAccount: false });
    expect(p.nationalIdMasked).toBe(`**********${syntheticNid(50).slice(-4)}`);

    const [c] = await db.select().from(consents).where(eq(consents.patientId, p.patientId));
    expect(c).toMatchObject({ granteeType: 'hospital', granteeHospitalId: w.hospitalId, createdBy: w.staff.userId });
    expect(c!.scopes).toEqual(['demographics', 'encounters', 'labs', 'documents']);

    // Staff and the hospital's doctor read the consented sections; diagnoses were not consented.
    const staffView = await api.gql(RECORD, { p: p.patientId }, { token: w.staff.token });
    expect(staffView.data!.patientRecord.accessibleSections).toEqual(['demographics', 'encounters', 'labs', 'documents']);
    expect(staffView.data!.patientRecord.demographics.firstName).toBe('Hany');
    expect(errorsByPath(staffView)).toEqual({ diagnoses: 'ROLE_NOT_PERMITTED', prescriptions: 'ROLE_NOT_PERMITTED', allergies: 'ROLE_NOT_PERMITTED' });

    const docView = await api.gql(RECORD, { p: p.patientId }, { token: w.docA.token });
    expect(errorsByPath(docView)).toEqual({ diagnoses: 'NO_CONSENT', prescriptions: 'NO_CONSENT', allergies: 'NO_CONSENT' });
    // A doctor elsewhere sees nothing.
    expect((await api.gql(RECORD, { p: p.patientId }, { token: w.docB.token })).data!.patientRecord.accessibleSections).toEqual([]);
  });

  it('intake refuses duplicates, missing consent, and roles that cannot register', async () => {
    const dup = await api.gql(INTAKE, { i: { nationalId: syntheticNid(1, 'female'), firstName: 'X', lastName: 'Y', consentAttested: true } }, { token: w.staff.token });
    expect(firstErrorCode(dup)).toBe('CONFLICT');
    const noConsent = await api.gql(INTAKE, { i: { nationalId: syntheticNid(51), firstName: 'X', lastName: 'Y', consentAttested: false } }, { token: w.staff.token });
    expect(firstErrorCode(noConsent)).toBe('BAD_USER_INPUT');
    const pharm = await api.gql(INTAKE, { i: { nationalId: syntheticNid(52), firstName: 'X', lastName: 'Y', consentAttested: true } }, { token: w.pharm.token });
    expect(firstErrorCode(pharm)).toBe('FORBIDDEN');
    const wrongHospital = await api.gql(
      INTAKE,
      { i: { nationalId: syntheticNid(53), firstName: 'X', lastName: 'Y', consentAttested: true, hospitalId: w.otherHospitalId } },
      { token: w.docA.token },
    );
    expect(firstErrorCode(wrongHospital)).toBe('FORBIDDEN');
  });

  it('a private doctor registering a patient gets the consent personally, for every section', async () => {
    const r = await api.gql(INTAKE, { i: { nationalId: syntheticNid(54), firstName: 'Nour', lastName: 'Samir', consentAttested: true } }, { token: w.docB.token });
    const view = await api.gql(RECORD, { p: r.data!.registerPatientAtIntake.patientId }, { token: w.docB.token });
    expect(view.data!.patientRecord.accessibleSections).toHaveLength(8);
    expect(view.errors).toBeUndefined();
  });
});

describe('a patient and their own record', () => {
  it('reads every section, edits contact details only, and sees who else looked', async () => {
    const mine = await api.gql(`{ myRecord { patientId accessibleSections demographics { firstName nationalIdMasked } diagnoses { id } } }`, {}, { token: w.patient1.token });
    expect(mine.errors).toBeUndefined();
    expect(mine.data!.myRecord).toMatchObject({ patientId: w.p1, demographics: { firstName: 'Sara', nationalIdMasked: `**********${syntheticNid(1, 'female').slice(-4)}` } });
    expect(mine.data!.myRecord.accessibleSections).toHaveLength(8);

    const upd = await api.gql(
      `mutation { updateMyProfile(input: { phone: "+201001234567", emergencyContactName: "Ali Hassan", emergencyContactPhone: "01112223334" }) { phone emergencyContact { name phone } } }`,
      {},
      { token: w.patient1.token },
    );
    expect(upd.data!.updateMyProfile).toEqual({ phone: '+201001234567', emergencyContact: { name: 'Ali Hassan', phone: '01112223334' } });
    const badPhone = await api.gql(`mutation { updateMyProfile(input: { phone: "abc" }) { phone } }`, {}, { token: w.patient1.token });
    expect(firstErrorCode(badPhone)).toBe('BAD_USER_INPUT');

    // Someone else's record, by id.
    const other = await api.gql(RECORD, { p: w.p2 }, { token: w.patient1.token });
    expect(firstErrorReason(other)).toBe('NOT_OWN_RECORD');

    // A doctor reads with consent; the patient's own reads don't show in the access log.
    await api.gql(GRANT, { i: { granteeType: 'doctor', granteeId: w.doctorBId, scopes: ['diagnoses'] } }, { token: w.patient1.token });
    await api.gql(`query($p: ID!) { patientRecord(patientId: $p) { diagnoses { id } } }`, { p: w.p1 }, { token: w.docB.token });
    const log = await api.gql(`{ myAccessLog { action section basis actorName actorRole } }`, {}, { token: w.patient1.token });
    expect(log.data!.myAccessLog).toEqual([
      { action: 'read', section: 'diagnoses', basis: 'consent', actorName: 'Dr Karim Fathy', actorRole: 'doctor' },
    ]);
  });

  it('admins never read records', async () => {
    const r = await api.gql(RECORD, { p: w.p1 }, { token: w.admin.token });
    expect(firstErrorCode(r)).toBe('FORBIDDEN');
  });
});

describe('consents', () => {
  it('grant → the grantee sees exactly those sections and is notified; revoke → gone at once', async () => {
    const g = await api.gql(GRANT, { i: { granteeType: 'doctor', granteeId: w.doctorBId, scopes: ['prescriptions', 'diagnoses'] } }, { token: w.patient1.token });
    expect(g.errors).toBeUndefined();
    expect(g.data!.grantConsent).toMatchObject({ granteeName: 'Dr Karim Fathy', scopes: ['diagnoses', 'prescriptions'], status: 'active', grantedByPatient: true });

    const view = await api.gql(RECORD, { p: w.p1 }, { token: w.docB.token });
    expect(view.data!.patientRecord.accessibleSections).toEqual(['diagnoses', 'prescriptions']);
    expect(view.data!.patientRecord.diagnoses).toEqual([]);
    expect(view.data!.patientRecord.demographics).toBeNull();

    const shared = await api.gql(`{ patientsSharedWithMe { patientId sections displayName } }`, {}, { token: w.docB.token });
    expect(shared.data!.patientsSharedWithMe).toEqual([{ patientId: w.p1, sections: ['diagnoses', 'prescriptions'], displayName: null }]);
    const notes = await api.gql(`{ myNotifications { type title } }`, {}, { token: w.docB.token });
    expect(notes.data!.myNotifications).toEqual([{ type: 'consent', title: 'A patient shared their record with you' }]);

    // Patient 2 can't revoke patient 1's consent, and can't tell it exists.
    expect(firstErrorCode(await api.gql(`mutation($id: ID!) { revokeConsent(id: $id) { id } }`, { id: g.data!.grantConsent.id }, { token: w.patient2.token }))).toBe('NOT_FOUND');

    const rev = await api.gql(`mutation($id: ID!) { revokeConsent(id: $id) { status revokedAt } }`, { id: g.data!.grantConsent.id }, { token: w.patient1.token });
    expect(rev.data!.revokeConsent.status).toBe('revoked');
    expect((await api.gql(RECORD, { p: w.p1 }, { token: w.docB.token })).data!.patientRecord.accessibleSections).toEqual([]);
    const again = await api.gql(`mutation($id: ID!) { revokeConsent(id: $id) { id } }`, { id: g.data!.grantConsent.id }, { token: w.patient1.token });
    expect(firstErrorCode(again)).toBe('CONFLICT');

    const list = await api.gql(`{ active: myConsents { id } all: myConsents(includeInactive: true) { status } }`, {}, { token: w.patient1.token });
    expect(list.data).toEqual({ active: [], all: [{ status: 'revoked' }] });
  });

  it('change → narrows or widens in one step, keeps the history, notifies only on more', async () => {
    const CHANGE = `mutation($id: ID!, $s: [RecordCategory!]!, $e: DateTime) { changeConsent(id: $id, scopes: $s, expiresAt: $e) { id scopes status expiresAt granteeName } }`;
    const g = await api.gql(GRANT, { i: { granteeType: 'doctor', granteeId: w.doctorBId, scopes: ['prescriptions', 'diagnoses', 'allergies'] } }, { token: w.patient1.token });
    const oldId = g.data!.grantConsent.id;

    const narrow = await api.gql(CHANGE, { id: oldId, s: ['allergies'] }, { token: w.patient1.token });
    expect(narrow.errors).toBeUndefined();
    expect(narrow.data!.changeConsent).toMatchObject({ scopes: ['allergies'], status: 'active', granteeName: 'Dr Karim Fathy', expiresAt: null });
    expect((await api.gql(RECORD, { p: w.p1 }, { token: w.docB.token })).data!.patientRecord.accessibleSections).toEqual(['allergies']);
    const list = await api.gql(`{ active: myConsents { id } all: myConsents(includeInactive: true) { id status } }`, {}, { token: w.patient1.token });
    expect(list.data!.active).toEqual([{ id: narrow.data!.changeConsent.id }]);
    expect(list.data!.all).toContainEqual({ id: oldId, status: 'revoked' });

    // Only the original grant notified the doctor; narrowing told them nothing.
    const notesAfterNarrow = await api.gql(`{ myNotifications { title } }`, {}, { token: w.docB.token });
    expect(notesAfterNarrow.data!.myNotifications).toHaveLength(1);

    const until = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const widen = await api.gql(CHANGE, { id: narrow.data!.changeConsent.id, s: ['allergies', 'labs'], e: until }, { token: w.patient1.token });
    expect(widen.data!.changeConsent).toMatchObject({ scopes: ['labs', 'allergies'], expiresAt: until });
    const notes = await api.gql(`{ myNotifications { title body } }`, {}, { token: w.docB.token });
    expect(notes.data!.myNotifications[0]).toEqual({ title: 'A patient shared more of their record with you', body: 'You can now also see: labs.' });

    // The replaced consent can't be changed again; someone else's can't be seen; empty is refused.
    expect(firstErrorCode(await api.gql(CHANGE, { id: oldId, s: ['labs'] }, { token: w.patient1.token }))).toBe('CONFLICT');
    expect(firstErrorCode(await api.gql(CHANGE, { id: widen.data!.changeConsent.id, s: ['labs'] }, { token: w.patient2.token }))).toBe('NOT_FOUND');
    expect(firstErrorCode(await api.gql(CHANGE, { id: widen.data!.changeConsent.id, s: [] }, { token: w.patient1.token }))).toBe('BAD_USER_INPUT');

    const changes = await db.select().from(auditLogs).where(eq(auditLogs.action, 'consent_changed')).orderBy(asc(auditLogs.id));
    expect(changes.map((c) => (c.details as { replaces: string }).replaces)).toEqual([oldId, narrow.data!.changeConsent.id]);
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it('a pharmacy given diagnoses still cannot read them (role cap)', async () => {
    await api.gql(GRANT, { i: { granteeType: 'pharmacy', granteeId: w.pharmacyId, scopes: ['diagnoses', 'prescriptions'] } }, { token: w.patient1.token });
    const view = await api.gql(RECORD, { p: w.p1 }, { token: w.pharm.token });
    expect(view.data!.patientRecord.accessibleSections).toEqual(['prescriptions']);
    expect(errorsByPath(view).diagnoses).toBe('ROLE_NOT_PERMITTED');
  });

  it('rejects unknown grantees, past expiry and non-patients', async () => {
    const unknown = await api.gql(GRANT, { i: { granteeType: 'hospital', granteeId: '00000000-0000-4000-8000-000000000000', scopes: ['labs'] } }, { token: w.patient1.token });
    expect(firstErrorCode(unknown)).toBe('NOT_FOUND');
    const past = await api.gql(GRANT, { i: { granteeType: 'hospital', granteeId: w.hospitalId, scopes: ['labs'], expiresAt: '2020-01-01T00:00:00Z' } }, { token: w.patient1.token });
    expect(firstErrorCode(past)).toBe('BAD_USER_INPUT');
    const doctor = await api.gql(GRANT, { i: { granteeType: 'hospital', granteeId: w.hospitalId, scopes: ['labs'] } }, { token: w.docA.token });
    expect(firstErrorCode(doctor)).toBe('FORBIDDEN');
  });
});

describe('emergency access (break-glass)', () => {
  const BREAK = `mutation($p: ID!, $r: String!) { breakGlass(patientId: $p, reason: $r) { id patientId expiresAt } }`;

  it('gives a doctor full access with a reason, notifies the patient, and goes to admin review', async () => {
    const short = await api.gql(BREAK, { p: w.p2, r: 'urgent' }, { token: w.docB.token });
    expect(firstErrorCode(short)).toBe('BAD_USER_INPUT');

    const ok = await api.gql(BREAK, { p: w.p2, r: 'Unconscious patient brought to the emergency room' }, { token: w.docB.token });
    expect(ok.errors).toBeUndefined();
    const minutes = (new Date(ok.data!.breakGlass.expiresAt).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(58);
    expect(minutes).toBeLessThanOrEqual(60);

    const view = await api.gql(RECORD, { p: w.p2 }, { token: w.docB.token });
    expect(view.errors).toBeUndefined();
    expect(view.data!.patientRecord.accessibleSections).toHaveLength(8);

    const notes = await api.gql(`{ myNotifications { type title } }`, {}, { token: w.patient2.token });
    expect(notes.data!.myNotifications).toEqual([{ type: 'security', title: 'Emergency access to your record' }]);
    const log = await api.gql(`{ myAccessLog { action basis } }`, {}, { token: w.patient2.token });
    expect(log.data!.myAccessLog.map((e: { action: string }) => e.action)).toContain('break_glass');
    expect(log.data!.myAccessLog.filter((e: { basis: string }) => e.basis === 'break_glass')).not.toHaveLength(0);

    const pending = await api.gql(`{ breakGlassAccesses { id doctorName reason reviewedAt } }`, {}, { token: w.admin.token });
    expect(pending.data!.breakGlassAccesses).toEqual([
      { id: ok.data!.breakGlass.id, doctorName: 'Dr Karim Fathy', reason: 'Unconscious patient brought to the emergency room', reviewedAt: null },
    ]);
    const REVIEW = `mutation($id: ID!) { reviewBreakGlass(id: $id, outcome: justified, notes: "Confirmed with ER log") { reviewOutcome reviewedAt } }`;
    const reviewed = await api.gql(REVIEW, { id: ok.data!.breakGlass.id }, { token: w.admin.token });
    expect(reviewed.data!.reviewBreakGlass.reviewOutcome).toBe('justified: Confirmed with ER log');
    expect(firstErrorCode(await api.gql(REVIEW, { id: ok.data!.breakGlass.id }, { token: w.admin.token }))).toBe('CONFLICT');
    expect((await api.gql(`{ breakGlassAccesses { id } }`, {}, { token: w.admin.token })).data!.breakGlassAccesses).toEqual([]);
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it('only doctors can break the glass', async () => {
    for (const actor of [w.staff, w.pharm, w.admin, w.patient1]) {
      const r = await api.gql(BREAK, { p: w.p2, r: 'Unconscious patient brought to the emergency room' }, { token: actor.token });
      expect(firstErrorCode(r)).toBe('FORBIDDEN');
    }
  });
});
