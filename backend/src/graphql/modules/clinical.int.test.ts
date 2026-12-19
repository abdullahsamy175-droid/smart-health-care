import { readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/client.js';
import { auditLogs, files, prescriptionItems, prescriptions } from '../../db/schema/index.js';
import { verifyAuditChain } from '../../services/audit/index.js';
import { buildWorld, type World } from '../../test/fixtures.js';
import { firstErrorCode, firstErrorReason, resetDatabase, startTestServer, type TestServer } from '../../test/helpers.js';

let api: TestServer;
let w: World;
let base: string;
beforeAll(async () => {
  api = await startTestServer();
  base = api.url.replace(/\/graphql$/, '');
});
afterAll(async () => {
  await api.close();
});
beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld(api);
});

const ALL = ['demographics', 'encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'];
async function share(patientToken: string, granteeType: string, granteeId: string, scopes = ALL) {
  const r = await api.gql(`mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id } }`, { i: { granteeType, granteeId, scopes } }, { token: patientToken });
  if (r.errors) throw new Error(JSON.stringify(r.errors));
}

const PDF = Buffer.from('%PDF-1.4\n% synthetic test document\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
async function upload(token: string | null, patientId: string, category: string, body: Buffer = PDF, type = 'application/pdf', name = 'cbc%20report.pdf') {
  const headers: Record<string, string> = { 'content-type': type, 'x-file-name': name };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${base}/api/files?patientId=${patientId}&category=${category}`, { method: 'POST', headers, body });
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}
async function download(token: string | null, fileId: string) {
  const res = await fetch(`${base}/api/files/${fileId}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) };
}

// ── Clinical records ──────────────────────────────────────────────────────
describe('clinical records', () => {
  it('a doctor with consent records a visit, diagnosis, allergy, condition and lab order; staff file the results', async () => {
    await share(w.patient1.token, 'hospital', w.hospitalId);
    const doc = { token: w.docA.token };

    const enc = await api.gql(
      `mutation($i: CreateEncounterInput!) { createEncounter(input: $i) { id type doctorName hospitalName chiefComplaint } }`,
      { i: { patientId: w.p1, type: 'outpatient', chiefComplaint: 'Cough for 2 weeks', hospitalId: w.hospitalId } },
      doc,
    );
    expect(enc.errors).toBeUndefined();
    expect(enc.data!.createEncounter).toMatchObject({ type: 'outpatient', doctorName: 'Dr Amal Hassan', hospitalName: 'Nile General' });
    const encounterId = enc.data!.createEncounter.id;

    const dx = await api.gql(
      `mutation($i: AddDiagnosisInput!) { addDiagnosis(input: $i) { id icd10Code status doctorName encounterId } }`,
      { i: { patientId: w.p1, encounterId, icd10Code: 'j45.9', description: 'Asthma, unspecified' } },
      doc,
    );
    expect(dx.data!.addDiagnosis).toMatchObject({ icd10Code: 'J45.9', status: 'provisional', doctorName: 'Dr Amal Hassan', encounterId });
    const confirmed = await api.gql(`mutation($id: ID!) { updateDiagnosisStatus(id: $id, status: confirmed) { status } }`, { id: dx.data!.addDiagnosis.id }, doc);
    expect(confirmed.data!.updateDiagnosisStatus.status).toBe('confirmed');

    const allergy = await api.gql(`mutation($i: RecordAllergyInput!) { recordAllergy(input: $i) { allergen medicationName severity } }`, { i: { patientId: w.p1, medicationId: w.meds.amoxicillin, severity: 'severe', reaction: 'Rash' } }, doc);
    expect(allergy.data!.recordAllergy).toEqual({ allergen: 'Amoxicillin', medicationName: 'Amoxicillin', severity: 'severe' });
    const cond = await api.gql(`mutation($i: AddChronicConditionInput!) { addChronicCondition(input: $i) { conditionName icd10Code } }`, { i: { patientId: w.p1, conditionName: 'Type 2 diabetes', icd10Code: 'E11' } }, doc);
    expect(cond.data!.addChronicCondition).toEqual({ conditionName: 'Type 2 diabetes', icd10Code: 'E11' });

    const order = await api.gql(`mutation($i: OrderLabInput!) { orderLab(input: $i) { id status } }`, { i: { patientId: w.p1, testName: 'Complete blood count', encounterId, hospitalId: w.hospitalId } }, doc);
    expect(order.data!.orderLab.status).toBe('ordered');

    const up = await upload(w.staff.token, w.p1, 'labs');
    expect(up.status).toBe(201);
    expect(up.body).toMatchObject({ originalName: 'cbc report.pdf', mimeType: 'application/pdf', category: 'labs' });
    const results = await api.gql(
      `mutation($i: RecordLabResultsInput!) { recordLabResults(input: $i) { status fileId resultedAt results { analyte value numericValue unit flag } } }`,
      { i: { patientId: w.p1, labReportId: order.data!.orderLab.id, fileId: up.body.id, summary: 'Mild anaemia', results: [{ analyte: 'Hemoglobin', value: '11.2', unit: 'g/dL', referenceRange: '12-16', flag: 'low' }] } },
      { token: w.staff.token },
    );
    expect(results.errors).toBeUndefined();
    expect(results.data!.recordLabResults).toMatchObject({ status: 'completed', fileId: up.body.id, results: [{ analyte: 'Hemoglobin', value: '11.2', numericValue: 11.2, unit: 'g/dL', flag: 'low' }] });
    const again = await api.gql(`mutation($i: RecordLabResultsInput!) { recordLabResults(input: $i) { id } }`, { i: { patientId: w.p1, labReportId: order.data!.orderLab.id, summary: 'x' } }, { token: w.staff.token });
    expect(firstErrorCode(again)).toBe('CONFLICT');

    // The patient sees all of it and is told about the results.
    const mine = await api.gql(`{ myRecord { encounters { chiefComplaint } diagnoses { status } allergies { allergen } chronicConditions { conditionName } labReports { testName status results { analyte } } } myNotifications { type } }`, {}, { token: w.patient1.token });
    expect(mine.errors).toBeUndefined();
    expect(mine.data!.myRecord).toEqual({
      encounters: [{ chiefComplaint: 'Cough for 2 weeks' }],
      diagnoses: [{ status: 'confirmed' }],
      allergies: [{ allergen: 'Amoxicillin' }],
      chronicConditions: [{ conditionName: 'Type 2 diabetes' }],
      labReports: [{ testName: 'Complete blood count', status: 'completed', results: [{ analyte: 'Hemoglobin' }] }],
    });
    expect(mine.data!.myNotifications.map((n: { type: string }) => n.type)).toContain('lab_result');
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it('enforces consent, role and ownership on writes', async () => {
    const enc = (token: string, extra = {}) =>
      api.gql(`mutation($i: CreateEncounterInput!) { createEncounter(input: $i) { id doctorName hospitalName } }`, { i: { patientId: w.p1, type: 'outpatient', ...extra } }, { token });

    expect(firstErrorReason(await enc(w.docB.token))).toBe('NO_CONSENT');
    await share(w.patient1.token, 'hospital', w.hospitalId, ['encounters', 'diagnoses']);
    // Staff record visits at their hospital and may name a doctor who works there.
    const staffVisit = await enc(w.staff.token, { doctorId: w.doctorAId });
    expect(staffVisit.data!.createEncounter).toMatchObject({ doctorName: 'Dr Amal Hassan', hospitalName: 'Nile General' });
    expect(firstErrorCode(await enc(w.staff.token, { doctorId: w.doctorBId }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await enc(w.docA.token, { occurredAt: '2999-01-01T00:00:00Z' }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await enc(w.docA.token, { hospitalId: w.otherHospitalId }))).toBe('FORBIDDEN');

    const DX = `mutation($i: AddDiagnosisInput!) { addDiagnosis(input: $i) { id } }`;
    expect(firstErrorCode(await api.gql(DX, { i: { patientId: w.p1, description: 'x' } }, { token: w.staff.token }))).toBe('FORBIDDEN');
    expect(firstErrorCode(await api.gql(DX, { i: { patientId: w.p1, description: 'x' } }, { token: w.patient1.token }))).toBe('FORBIDDEN');
    expect(firstErrorCode(await api.gql(DX, { i: { patientId: w.p1, description: 'x', icd10Code: 'not-a-code' } }, { token: w.docA.token }))).toBe('BAD_USER_INPUT');

    // A visit of another patient can't be attached.
    await share(w.patient2.token, 'hospital', w.hospitalId, ['encounters', 'diagnoses']);
    const otherVisit = await enc(w.docA.token);
    const p2Visit = await api.gql(`mutation($i: CreateEncounterInput!) { createEncounter(input: $i) { id } }`, { i: { patientId: w.p2, type: 'emergency' } }, { token: w.docA.token });
    expect(otherVisit.errors).toBeUndefined();
    expect(firstErrorCode(await api.gql(DX, { i: { patientId: w.p1, description: 'x', encounterId: p2Visit.data!.createEncounter.id } }, { token: w.docA.token }))).toBe('BAD_USER_INPUT');

    // Only the diagnosing doctor changes a diagnosis.
    const dx = await api.gql(DX, { i: { patientId: w.p1, description: 'Bronchitis' } }, { token: w.docA.token });
    await share(w.patient1.token, 'doctor', w.doctorBId, ['diagnoses']);
    const byOther = await api.gql(`mutation($id: ID!) { updateDiagnosisStatus(id: $id, status: ruled_out) { status } }`, { id: dx.data!.addDiagnosis.id }, { token: w.docB.token });
    expect(firstErrorCode(byOther)).toBe('FORBIDDEN');
  });
});

// ── Prescriptions ─────────────────────────────────────────────────────────
describe('prescriptions', () => {
  const CREATE = `mutation($i: CreatePrescriptionInput!) { createPrescription(input: $i) {
    prescription { id publicCode status expiresAt doctorName items { id genericName quantity dispensedQuantity } }
    warnings { type severity medication }
  } }`;
  const LOOKUP = `query($c: String!) { prescriptionByCode(code: $c) {
    signatureValid patient { firstName lastName age gender } allergyAlerts { medication severity }
    prescription { status items { id genericName quantity dispensedQuantity } }
  } }`;
  const DISPENSE = `mutation($c: String!, $items: [DispenseItemInput!]!) { dispensePrescription(code: $c, items: $items) { prescription { status items { dispensedQuantity } } } }`;

  async function prescribe(items?: Array<Record<string, unknown>>, extra = {}) {
    items ??= [{ medicationId: w.meds.paracetamol, dosage: '1 tablet', frequency: 'every 8 hours', quantity: 20, durationDays: 7 }];
    return api.gql(CREATE, { i: { patientId: w.p1, items, ...extra } }, { token: w.docB.token });
  }

  it('issue → pharmacy looks up by code → partial and full dispensing', async () => {
    await share(w.patient1.token, 'doctor', w.doctorBId, ['prescriptions', 'allergies']);
    const r = await prescribe([
      { medicationId: w.meds.paracetamol, dosage: '1 tablet', frequency: 'every 8 hours', quantity: 20 },
      { medicationId: w.meds.ibuprofen, dosage: '1 tablet', frequency: 'twice daily', quantity: 10 },
    ]);
    expect(r.errors).toBeUndefined();
    const rx = r.data!.createPrescription.prescription;
    expect(rx).toMatchObject({ status: 'issued', doctorName: 'Dr Karim Fathy' });
    expect(rx.publicCode).toMatch(/^RX-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(r.data!.createPrescription.warnings).toEqual([]);
    const days = (new Date(rx.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(30);

    // The pharmacist types the code loosely; sees this prescription and a minimal patient view.
    const typed = rx.publicCode.toLowerCase().replaceAll('-', ' ');
    const look = await api.gql(LOOKUP, { c: typed }, { token: w.pharm.token });
    expect(look.errors).toBeUndefined();
    expect(look.data!.prescriptionByCode).toMatchObject({ signatureValid: true, patient: { firstName: 'Sara', lastName: 'Ali', gender: 'female' }, allergyAlerts: [], prescription: { status: 'issued' } });
    expect(look.data!.prescriptionByCode.patient.age).toBeGreaterThanOrEqual(36);

    const [para, ibu] = look.data!.prescriptionByCode.prescription.items as Array<{ id: string; genericName: string }>;
    const over = await api.gql(DISPENSE, { c: rx.publicCode, items: [{ prescriptionItemId: para!.id, quantity: 21 }] }, { token: w.pharm.token });
    expect(firstErrorCode(over)).toBe('BAD_USER_INPUT');
    const part = await api.gql(DISPENSE, { c: rx.publicCode, items: [{ prescriptionItemId: para!.id, quantity: 20 }] }, { token: w.pharm.token });
    expect(part.data!.dispensePrescription.prescription.status).toBe('partially_dispensed');
    const rest = await api.gql(DISPENSE, { c: rx.publicCode, items: [{ prescriptionItemId: ibu!.id, quantity: 10 }] }, { token: w.pharm.token });
    expect(rest.data!.dispensePrescription.prescription).toEqual({ status: 'dispensed', items: [{ dispensedQuantity: 20 }, { dispensedQuantity: 10 }] });
    const third = await api.gql(DISPENSE, { c: rx.publicCode, items: [{ prescriptionItemId: ibu!.id, quantity: 1 }] }, { token: w.pharm.token });
    expect(firstErrorCode(third)).toBe('CONFLICT');

    // The patient is told at each step and sees the pharmacy lookup in their access log.
    const p = await api.gql(`{ myNotifications { title } myAccessLog { action basis actorRole } }`, {}, { token: w.patient1.token });
    expect(p.data!.myNotifications.map((n: { title: string }) => n.title)).toEqual(['Prescription dispensed', 'Prescription partly dispensed', 'New prescription']);
    expect(p.data!.myAccessLog).toContainEqual({ action: 'read', basis: 'prescription_code', actorRole: 'pharmacist' });
    expect(p.data!.myAccessLog.filter((e: { action: string }) => e.action === 'dispense')).toHaveLength(2);
  });

  it('a serious allergy blocks the prescription until the doctor gives a reason, which is audited', async () => {
    await share(w.patient1.token, 'doctor', w.doctorBId, ['prescriptions', 'allergies']);
    await api.gql(`mutation($i: RecordAllergyInput!) { recordAllergy(input: $i) { id } }`, { i: { patientId: w.p1, medicationId: w.meds.amoxicillin, severity: 'life_threatening' } }, { token: w.docB.token });
    const amox = [{ medicationId: w.meds.amoxicillin, dosage: '1 capsule', frequency: 'every 8 hours', quantity: 21 }];

    const blocked = await prescribe(amox);
    expect(firstErrorCode(blocked)).toBe('INTERACTION_WARNING');
    expect(blocked.errors![0]!.extensions).toMatchObject({ highestSeverity: 'contraindicated', findings: [{ type: 'drug_allergy', medication: 'Amoxicillin' }] });
    expect(await db.$count(prescriptions)).toBe(0);

    const overridden = await prescribe(amox, { overrideReason: 'Allergy history disputed; supervised first dose in clinic' });
    expect(overridden.errors).toBeUndefined();
    expect(overridden.data!.createPrescription.warnings).toEqual([{ type: 'drug_allergy', severity: 'contraindicated', medication: 'Amoxicillin' }]);
    const [o] = await db.select().from(auditLogs).where(eq(auditLogs.action, 'interaction_override'));
    expect(o!.patientId).toBe(w.p1);

    // The pharmacist is alerted to the allergy for this medicine only.
    const look = await api.gql(LOOKUP, { c: overridden.data!.createPrescription.prescription.publicCode }, { token: w.pharm.token });
    expect(look.data!.prescriptionByCode.allergyAlerts).toEqual([{ medication: 'Amoxicillin', severity: 'life_threatening' }]);

    // Moderate warnings (already on it) don't block.
    const dup = await prescribe([{ medicationId: w.meds.paracetamol, dosage: '1', frequency: 'daily', quantity: 5 }]);
    const dup2 = await prescribe([{ medicationId: w.meds.paracetamol, dosage: '1', frequency: 'daily', quantity: 5 }]);
    expect(dup.data!.createPrescription.warnings).toEqual([]);
    expect(dup2.data!.createPrescription.warnings).toEqual([{ type: 'duplicate_therapy', severity: 'moderate', medication: 'Paracetamol' }]);
  });

  it('cancelled, expired and tampered prescriptions cannot be dispensed', async () => {
    await share(w.patient1.token, 'doctor', w.doctorBId, ['prescriptions']);
    await share(w.patient1.token, 'hospital', w.hospitalId, ['prescriptions']);

    // Cancel: only the prescriber.
    const a = (await prescribe()).data!.createPrescription.prescription;
    const CANCEL = `mutation($id: ID!) { cancelPrescription(id: $id, reason: "Wrong dose") { status cancelReason } }`;
    expect(firstErrorCode(await api.gql(CANCEL, { id: a.id }, { token: w.docA.token }))).toBe('FORBIDDEN');
    expect((await api.gql(CANCEL, { id: a.id }, { token: w.docB.token })).data!.cancelPrescription).toEqual({ status: 'cancelled', cancelReason: 'Wrong dose' });
    const d1 = await api.gql(DISPENSE, { c: a.publicCode, items: [{ prescriptionItemId: a.items[0].id, quantity: 1 }] }, { token: w.pharm.token });
    expect(firstErrorCode(d1)).toBe('CONFLICT');

    // Partly dispensed can't be cancelled.
    const b = (await prescribe()).data!.createPrescription.prescription;
    await api.gql(DISPENSE, { c: b.publicCode, items: [{ prescriptionItemId: b.items[0].id, quantity: 5 }] }, { token: w.pharm.token });
    expect(firstErrorCode(await api.gql(CANCEL, { id: b.id }, { token: w.docB.token }))).toBe('CONFLICT');

    // Expired.
    const c = (await prescribe()).data!.createPrescription.prescription;
    await db.update(prescriptions).set({ issuedAt: sql`now() - interval '40 days'` as never, expiresAt: sql`now() - interval '10 days'` as never }).where(eq(prescriptions.id, c.id));
    expect((await api.gql(LOOKUP, { c: c.publicCode }, { token: w.pharm.token })).data!.prescriptionByCode.prescription.status).toBe('expired');
    const d3 = await api.gql(DISPENSE, { c: c.publicCode, items: [{ prescriptionItemId: c.items[0].id, quantity: 1 }] }, { token: w.pharm.token });
    expect(firstErrorCode(d3)).toBe('CONFLICT');

    // Tampered: quantity changed directly in the database after signing.
    const d = (await prescribe()).data!.createPrescription.prescription;
    await db.update(prescriptionItems).set({ quantity: 200 }).where(eq(prescriptionItems.id, d.items[0].id));
    expect((await api.gql(LOOKUP, { c: d.publicCode }, { token: w.pharm.token })).data!.prescriptionByCode.signatureValid).toBe(false);
    const d4 = await api.gql(DISPENSE, { c: d.publicCode, items: [{ prescriptionItemId: d.items[0].id, quantity: 1 }] }, { token: w.pharm.token });
    expect(firstErrorReason(d4)).toBe('SIGNATURE_INVALID');
  });

  it('codes: unknown ones are audited, malformed ones rejected, and only pharmacists look them up', async () => {
    expect(firstErrorCode(await api.gql(LOOKUP, { c: 'RX-0000-0000-0000' }, { token: w.pharm.token }))).toBe('NOT_FOUND');
    const [miss] = await db.select().from(auditLogs).where(eq(auditLogs.entityType, 'prescription_lookup'));
    expect(miss!.details).toEqual({ found: false });
    expect(firstErrorCode(await api.gql(LOOKUP, { c: 'hello' }, { token: w.pharm.token }))).toBe('BAD_USER_INPUT');
    expect(firstErrorCode(await api.gql(LOOKUP, { c: 'RX-0000-0000-0000' }, { token: w.docA.token }))).toBe('FORBIDDEN');
    // Without consent a doctor can't prescribe; a pharmacist never can.
    expect(firstErrorReason(await prescribe())).toBe('NO_CONSENT');
    const byPharm = await api.gql(CREATE, { i: { patientId: w.p1, items: [{ medicationId: w.meds.paracetamol, dosage: '1', frequency: 'daily', quantity: 1 }] } }, { token: w.pharm.token });
    expect(firstErrorCode(byPharm)).toBe('FORBIDDEN');
  });
});

// ── Files ─────────────────────────────────────────────────────────────────
describe('files', () => {
  it('download follows consent for the file’s category and is served safely', async () => {
    await share(w.patient1.token, 'hospital', w.hospitalId, ['labs', 'documents']);
    const up = await upload(w.staff.token, w.p1, 'documents', PDF, 'application/pdf', encodeURIComponent('تقرير خروج.pdf'));
    expect(up.status).toBe(201);
    expect(up.body.originalName).toBe('تقرير خروج.pdf');

    const staff = await download(w.staff.token, up.body.id);
    expect(staff.status).toBe(200);
    expect(staff.bytes.equals(PDF)).toBe(true);
    expect(staff.headers.get('content-type')).toBe('application/pdf');
    expect(staff.headers.get('content-disposition')).toMatch(/^attachment;/);
    expect(staff.headers.get('x-content-type-options')).toBe('nosniff');
    expect(staff.headers.get('cache-control')).toBe('private, no-store');

    expect((await download(w.patient1.token, up.body.id)).status).toBe(200); // own record
    const other = await download(w.docB.token, up.body.id);
    expect(other.status).toBe(403);
    expect(JSON.parse(other.bytes.toString()).error.reason).toBe('NO_CONSENT');
    expect((await download(null, up.body.id)).status).toBe(401);
    expect((await download(w.staff.token, '00000000-0000-4000-8000-000000000000')).status).toBe(404);

    const docs = await api.gql(`query($p: ID!) { patientRecord(patientId: $p) { documents { originalName downloadUrl } } }`, { p: w.p1 }, { token: w.staff.token });
    expect(docs.data!.patientRecord.documents).toEqual([{ originalName: 'تقرير خروج.pdf', downloadUrl: `/api/files/${up.body.id}` }]);
  });

  it('rejects fake types, wrong content types, oversize files and roles without upload rights', async () => {
    await share(w.patient1.token, 'hospital', w.hospitalId, ['labs', 'documents']);
    const filesOnDisk = async () => {
      const dir = path.join(tmpdir(), 'smart-healthcare-test-uploads');
      const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
      return entries.filter((e) => e.isFile()).length;
    };
    const before = await filesOnDisk();
    const fake = await upload(w.staff.token, w.p1, 'labs', Buffer.from('<script>alert(1)</script>'));
    expect(fake.status).toBe(400);
    const pngAsPdf = await upload(w.staff.token, w.p1, 'labs', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]));
    expect(pngAsPdf.status).toBe(400);
    expect((await upload(w.staff.token, w.p1, 'labs', Buffer.from('hello'), 'text/plain')).status).toBe(415);
    expect((await upload(w.staff.token, w.p1, 'labs', Buffer.concat([PDF, Buffer.alloc(1_100_000)]))).status).toBe(413);
    expect((await upload(w.staff.token, w.p1, 'prescriptions')).status).toBe(400);
    expect((await upload(w.pharm.token, w.p1, 'labs')).status).toBe(403);
    expect((await upload(w.docB.token, w.p1, 'labs')).body.error.reason).toBe('NO_CONSENT');
    expect((await upload(null, w.p1, 'labs')).status).toBe(401);
    expect(await db.$count(files)).toBe(0);
    expect(await filesOnDisk()).toBe(before); // refused uploads leave no bytes behind
  });

  it('detects a stored file that was altered on disk', async () => {
    await share(w.patient1.token, 'hospital', w.hospitalId, ['labs']);
    const up = await upload(w.staff.token, w.p1, 'labs');
    const [f] = await db.select().from(files).where(eq(files.id, up.body.id));
    await writeFile(path.join(tmpdir(), 'smart-healthcare-test-uploads', f!.storageKey), Buffer.from('%PDF-1.4 altered'));
    const r = await download(w.staff.token, up.body.id);
    expect(r.status).toBe(409);
    expect(JSON.parse(r.bytes.toString()).error.reason).toBe('FILE_CORRUPTED');
  });
});
