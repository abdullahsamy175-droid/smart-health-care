import { readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/client.js';
import { auditLogs, files, pharmacies, prescriptionDispensations, prescriptionItems, prescriptions } from '../../db/schema/index.js';
import { verifyAuditChain } from '../../services/audit/index.js';
import { buildWorld, syntheticNid, type World } from '../../test/fixtures.js';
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
      `mutation($i: AddDiagnosisInput!) { addDiagnosis(input: $i) { id icd10Code status doctorName hospitalName encounterId } }`,
      { i: { patientId: w.p1, encounterId, icd10Code: 'j45.9', description: 'Asthma, unspecified' } },
      doc,
    );
    // A diagnosis made in a visit carries that visit's hospital, so the history can say where.
    expect(dx.data!.addDiagnosis).toMatchObject({ icd10Code: 'J45.9', status: 'provisional', doctorName: 'Dr Amal Hassan', hospitalName: 'Nile General', encounterId });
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

// ── What the doctor dashboard reads ──────────────────────────────────────
describe('doctor dashboard', () => {
  const ISSUED = `{ myIssuedPrescriptions { patientName prescription { id patientId mine status } } }`;
  const items = () => [{ medicationId: w.meds.paracetamol, dosage: '1 tablet', frequency: 'every 8 hours', quantity: 20 }];

  it('lists the prescriptions a doctor wrote, only while the patient still shares them, and marks them as theirs', async () => {
    const grant = await api.gql(
      `mutation($i: GrantConsentInput!) { grantConsent(input: $i) { id } }`,
      { i: { granteeType: 'doctor', granteeId: w.doctorBId, scopes: ['demographics', 'prescriptions'] } },
      { token: w.patient1.token },
    );
    const made = await api.gql(`mutation($i: CreatePrescriptionInput!) { createPrescription(input: $i) { prescription { id mine } } }`, { i: { patientId: w.p1, items: items() } }, { token: w.docB.token });
    expect(made.data!.createPrescription.prescription.mine).toBe(true);

    const list = await api.gql(ISSUED, {}, { token: w.docB.token });
    expect(list.errors).toBeUndefined();
    expect(list.data!.myIssuedPrescriptions).toEqual([
      { patientName: 'Sara Ali', prescription: { id: made.data!.createPrescription.prescription.id, patientId: w.p1, mine: true, status: 'issued' } },
    ]);
    const reads = await db.select().from(auditLogs).where(eq(auditLogs.patientId, w.p1));
    expect(reads.map((r) => r.details)).toContainEqual({ section: 'prescriptions', basis: 'consent', view: 'issued_by_me' });

    // Another doctor reading the same prescription through the patient's record: not theirs.
    await share(w.patient1.token, 'doctor', w.doctorAId, ['prescriptions']);
    const other = await api.gql(`query($p: ID!) { patientRecord(patientId: $p) { prescriptions { mine } } }`, { p: w.p1 }, { token: w.docA.token });
    expect(other.data!.patientRecord.prescriptions).toEqual([{ mine: false }]);
    expect((await api.gql(ISSUED, {}, { token: w.docA.token })).data!.myIssuedPrescriptions).toEqual([]);

    // The patient stops sharing: the list is empty at once.
    await api.gql(`mutation($id: ID!) { revokeConsent(id: $id) { id } }`, { id: grant.data!.grantConsent.id }, { token: w.patient1.token });
    expect((await api.gql(ISSUED, {}, { token: w.docB.token })).data!.myIssuedPrescriptions).toEqual([]);
    expect(firstErrorCode(await api.gql(ISSUED, {}, { token: w.pharm.token }))).toBe('FORBIDDEN');
  });

  it('shows a doctor their own emergency accesses and when the current one ends', async () => {
    const LOOK = `query($n: String!) { findPatient(nationalId: $n) { accessibleSections emergencyAccessUntil } }`;
    const MINE = `{ myEmergencyAccesses { patientId patientName reason active reviewOutcome } }`;
    const nid = syntheticNid(2, 'male');
    expect((await api.gql(LOOK, { n: nid }, { token: w.docB.token })).data!.findPatient).toEqual({ accessibleSections: [], emergencyAccessUntil: null });
    expect((await api.gql(MINE, {}, { token: w.docB.token })).data!.myEmergencyAccesses).toEqual([]);

    const bg = await api.gql(`mutation($p: ID!) { breakGlass(patientId: $p, reason: "Unconscious patient brought to the emergency room", durationMinutes: 30) { expiresAt } }`, { p: w.p2 }, { token: w.docB.token });
    const until = bg.data!.breakGlass.expiresAt;
    const look = await api.gql(LOOK, { n: nid }, { token: w.docB.token });
    expect(look.data!.findPatient.accessibleSections).toHaveLength(8);
    expect(new Date(look.data!.findPatient.emergencyAccessUntil).getTime()).toBe(new Date(until).getTime());
    const rec = await api.gql(`query($p: ID!) { patientRecord(patientId: $p) { emergencyAccessUntil } }`, { p: w.p2 }, { token: w.docB.token });
    expect(new Date(rec.data!.patientRecord.emergencyAccessUntil).getTime()).toBe(new Date(until).getTime());

    expect((await api.gql(MINE, {}, { token: w.docB.token })).data!.myEmergencyAccesses).toEqual([
      { patientId: w.p2, patientName: 'Youssef Adel', reason: 'Unconscious patient brought to the emergency room', active: true, reviewOutcome: null },
    ]);
    // Once it has ended, the doctor keeps the history but no longer sees who it was.
    await db.execute(sql`update break_glass_accesses set started_at = now() - interval '2 hours', expires_at = now() - interval '1 hour'`);
    expect((await api.gql(MINE, {}, { token: w.docB.token })).data!.myEmergencyAccesses).toMatchObject([{ patientName: null, active: false }]);
    expect((await api.gql(LOOK, { n: nid }, { token: w.docB.token })).data!.findPatient.emergencyAccessUntil).toBeNull();

    // Nobody else sees it; only doctors can ask.
    expect((await api.gql(MINE, {}, { token: w.docA.token })).data!.myEmergencyAccesses).toEqual([]);
    expect(firstErrorCode(await api.gql(MINE, {}, { token: w.staff.token }))).toBe('FORBIDDEN');
  });

  it('myHospitals lists where a doctor or staff member works', async () => {
    const Q = `{ myHospitals { name } }`;
    expect((await api.gql(Q, {}, { token: w.docA.token })).data!.myHospitals).toEqual([{ name: 'Nile General' }]);
    expect((await api.gql(Q, {}, { token: w.docB.token })).data!.myHospitals).toEqual([]);
    expect((await api.gql(Q, {}, { token: w.staff.token })).data!.myHospitals).toEqual([{ name: 'Nile General' }]);
    expect((await api.gql(Q, {}, { token: w.patient1.token })).data!.myHospitals).toEqual([]);
  });
});

describe('pharmacy dashboard', () => {
  const LOOKUP = `query($c: String!) { prescriptionByCode(code: $c) {
    prescription { id items { id } }
    dispensations { pharmacyName byYourPharmacy dispensedBy notes items { genericName strength quantity } }
  } }`;
  const REGISTER = `{ pharmacyDispensations { dispensedBy publicCode patientName prescriptionStatus notes items { genericName quantity } } }`;

  it('shows earlier handovers and the pharmacy’s own register, naming other pharmacies’ staff to no one', async () => {
    await share(w.patient1.token, 'doctor', w.doctorBId, ['prescriptions']);
    const created = await api.gql(
      `mutation($i: CreatePrescriptionInput!) { createPrescription(input: $i) { prescription { publicCode items { id } } } }`,
      { i: { patientId: w.p1, items: [{ medicationId: w.meds.paracetamol, dosage: '1 tablet', frequency: 'every 8 hours', quantity: 20 }] } },
      { token: w.docB.token },
    );
    const { publicCode, items } = created.data!.createPrescription.prescription;
    const itemId = items[0].id as string;

    // Another pharmacy handed over 5 first (written straight to the table: the world has one pharmacy).
    const [other] = await db.insert(pharmacies).values({ name: 'Sea Breeze Pharmacy', licenseNumber: 'P-002', governorate: 'Alexandria', city: 'Smouha' }).returning();
    const [rx] = await db.select({ id: prescriptions.id }).from(prescriptions).where(eq(prescriptions.publicCode, publicCode));
    await db.insert(prescriptionDispensations).values({ prescriptionId: rx!.id, pharmacyId: other!.id, dispensedBy: w.pharm.userId, items: [{ prescriptionItemId: itemId, quantity: 5 }], notes: 'their note' });
    await db.update(prescriptionItems).set({ dispensedQuantity: 5 }).where(eq(prescriptionItems.id, itemId));
    await db.update(prescriptions).set({ status: 'partially_dispensed' }).where(eq(prescriptions.id, rx!.id));

    const d = await api.gql(
      `mutation($c: String!, $items: [DispenseItemInput!]!, $n: String) { dispensePrescription(code: $c, items: $items, notes: $n) { prescription { status } } }`,
      { c: publicCode, items: [{ prescriptionItemId: itemId, quantity: 10 }], n: '10 now, 5 next week' },
      { token: w.pharm.token },
    );
    expect(d.errors).toBeUndefined();

    const look = await api.gql(LOOKUP, { c: publicCode }, { token: w.pharm.token });
    expect(look.data!.prescriptionByCode.dispensations).toEqual([
      { pharmacyName: 'Sea Breeze Pharmacy', byYourPharmacy: false, dispensedBy: null, notes: null, items: [{ genericName: 'Paracetamol', strength: '500 mg', quantity: 5 }] },
      { pharmacyName: 'Lotus Pharmacy', byYourPharmacy: true, dispensedBy: 'Omar Pharmacist', notes: '10 now, 5 next week', items: [{ genericName: 'Paracetamol', strength: '500 mg', quantity: 10 }] },
    ]);

    // The register lists only this pharmacy's own handover, and viewing it is audited.
    const reg = await api.gql(REGISTER, {}, { token: w.pharm.token });
    expect(reg.data!.pharmacyDispensations).toEqual([
      { dispensedBy: 'Omar Pharmacist', publicCode, patientName: 'Sara Ali', prescriptionStatus: 'partially_dispensed', notes: '10 now, 5 next week', items: [{ genericName: 'Paracetamol', quantity: 10 }] },
    ]);
    const logged = await db.select().from(auditLogs).where(eq(auditLogs.entityType, 'dispensing_register'));
    expect(logged).toHaveLength(1);

    expect(firstErrorCode(await api.gql(REGISTER, {}, { token: w.docB.token }))).toBe('FORBIDDEN');
    expect(firstErrorCode(await api.gql(REGISTER, {}, { token: w.patient1.token }))).toBe('FORBIDDEN');

    // The record's history shows each handover too: which pharmacy and what, but no pharmacist's
    // name or note, for the patient and for the prescribing doctor alike.
    const HISTORY = `dispensations { pharmacyName byYourPharmacy dispensedBy notes items { genericName quantity } }`;
    const expected = [
      { pharmacyName: 'Sea Breeze Pharmacy', byYourPharmacy: false, dispensedBy: null, notes: null, items: [{ genericName: 'Paracetamol', quantity: 5 }] },
      { pharmacyName: 'Lotus Pharmacy', byYourPharmacy: false, dispensedBy: null, notes: null, items: [{ genericName: 'Paracetamol', quantity: 10 }] },
    ];
    const own = await api.gql(`{ myRecord { prescriptions { hospitalName ${HISTORY} } } }`, {}, { token: w.patient1.token });
    expect(own.errors).toBeUndefined();
    expect(own.data!.myRecord.prescriptions).toEqual([{ hospitalName: null, dispensations: expected }]);
    const byDoctor = await api.gql(`query($p: ID!) { patientRecord(patientId: $p) { prescriptions { ${HISTORY} } } }`, { p: w.p1 }, { token: w.docB.token });
    expect(byDoctor.data!.patientRecord.prescriptions[0].dispensations).toEqual(expected);
  });
});

describe('hospital lab queue', () => {
  const QUEUE = `{ hospitalLabOrders { patientName orderedBy labReport { id patientId testName status hospitalName } } }`;
  const ORDER = `mutation($i: OrderLabInput!) { orderLab(input: $i) { id } }`;

  it('lists open orders at the hospital for patients whose labs may be read, until they are resulted', async () => {
    // Sara shares everything with Nile General; Youssef shares only with Dr Amal herself.
    await share(w.patient1.token, 'hospital', w.hospitalId);
    await share(w.patient2.token, 'doctor', w.doctorAId);
    const sara = await api.gql(ORDER, { i: { patientId: w.p1, testName: 'Complete blood count', hospitalId: w.hospitalId } }, { token: w.docA.token });
    const youssef = await api.gql(ORDER, { i: { patientId: w.p2, testName: 'HbA1c', hospitalId: w.hospitalId } }, { token: w.docA.token });
    expect(sara.errors).toBeUndefined();
    expect(youssef.errors).toBeUndefined();
    // Not ordered at a hospital: never in any lab's queue.
    await api.gql(ORDER, { i: { patientId: w.p1, testName: 'Ferritin' } }, { token: w.docA.token });

    const staffView = await api.gql(QUEUE, {}, { token: w.staff.token });
    expect(staffView.errors).toBeUndefined();
    expect(staffView.data!.hospitalLabOrders).toEqual([
      { patientName: 'Sara Ali', orderedBy: 'Dr Amal Hassan', labReport: { id: sara.data!.orderLab.id, patientId: w.p1, testName: 'Complete blood count', status: 'ordered', hospitalName: 'Nile General' } },
    ]);
    // The doctor sees both: Youssef shares with her directly.
    const doctorView = await api.gql(QUEUE, {}, { token: w.docA.token });
    expect(doctorView.data!.hospitalLabOrders.map((o: { labReport: { testName: string } }) => o.labReport.testName)).toEqual(['Complete blood count', 'HbA1c']);

    // Each patient shown is audited as a lab read.
    const reads = await db.select().from(auditLogs).where(and(eq(auditLogs.patientId, w.p1), eq(auditLogs.action, 'read')));
    expect(reads.some((r) => (r.details as Record<string, unknown>).view === 'lab_queue')).toBe(true);

    const done = await api.gql(
      `mutation($i: RecordLabResultsInput!) { recordLabResults(input: $i) { status } }`,
      { i: { patientId: w.p1, labReportId: sara.data!.orderLab.id, results: [{ analyte: 'Haemoglobin', value: '12.9', unit: 'g/dL', referenceRange: '12-15.5', flag: 'normal' }] } },
      { token: w.staff.token },
    );
    expect(done.data!.recordLabResults.status).toBe('completed');
    expect((await api.gql(QUEUE, {}, { token: w.staff.token })).data!.hospitalLabOrders).toEqual([]);

    expect(firstErrorCode(await api.gql(QUEUE, {}, { token: w.docB.token }))).toBe('FORBIDDEN'); // no hospital
    expect(firstErrorCode(await api.gql(QUEUE, {}, { token: w.pharm.token }))).toBe('FORBIDDEN');
  });
});
