import { activeBreakGlassUntil, RECORD_CATEGORIES, readableCategories, type RecordCategory } from '../../services/authz/policy.js';
import * as patientsService from '../../services/patients/service.js';
import * as read from '../../services/records/read.js';
import { notFound, paging as pagingSchema, parseInput, uuid } from '../../services/shared/validation.js';
import { caller, type GraphQLContext, rateLimit } from '../context.js';
import { AppError } from '../errors.js';

/** A pharmacy handover as loaded with a prescription, before it is shown to the caller. */
interface Handover {
  pharmacyId: string;
  dispensedBy: string;
  notes: string | null;
}

export const recordsTypeDefs = /* GraphQL */ `
  type EmergencyContact {
    name: String!
    phone: String
    relation: String
  }

  type Demographics {
    patientId: ID!
    "Only the last 4 digits are shown."
    nationalIdMasked: String!
    firstName: String!
    lastName: String!
    dateOfBirth: String!
    gender: String!
    "A+, A-, B+, B-, AB+, AB-, O+, O- or unknown"
    bloodType: String!
    phone: String
    governorate: String
    address: String
    emergencyContact: EmergencyContact
    "False for a patient registered at a hospital who has not signed up yet"
    hasAccount: Boolean!
    updatedAt: DateTime!
  }

  type Encounter {
    id: ID!
    patientId: ID!
    "outpatient, inpatient, emergency, telemedicine or follow_up"
    type: String!
    occurredAt: DateTime!
    chiefComplaint: String
    notes: String
    externalRef: String
    doctorId: ID
    doctorName: String
    hospitalId: ID
    hospitalName: String
    createdAt: DateTime!
  }

  type Diagnosis {
    id: ID!
    patientId: ID!
    encounterId: ID
    icd10Code: String
    description: String!
    "provisional, confirmed, resolved or ruled_out"
    status: String!
    diagnosedAt: DateTime!
    notes: String
    doctorId: ID!
    doctorName: String!
    "The hospital of the visit it was made in, if any"
    hospitalName: String
    "True when the signed-in doctor made this diagnosis (only they can change its status)"
    mine: Boolean!
  }

  type Allergy {
    id: ID!
    allergen: String!
    medicationId: ID
    medicationName: String
    reaction: String
    "mild, moderate, severe or life_threatening"
    severity: String!
    isActive: Boolean!
    createdAt: DateTime!
  }

  type ChronicCondition {
    id: ID!
    conditionName: String!
    icd10Code: String
    diagnosedOn: String
    notes: String
    isActive: Boolean!
    createdAt: DateTime!
  }

  type LabResult {
    id: ID!
    analyte: String!
    value: String!
    numericValue: Float
    unit: String
    referenceRange: String
    "normal, low, high, critical_low, critical_high or abnormal"
    flag: String
  }

  type LabReport {
    id: ID!
    patientId: ID!
    encounterId: ID
    testName: String!
    "ordered, in_progress, completed or cancelled"
    status: String!
    orderedAt: DateTime!
    resultedAt: DateTime
    summary: String
    "Download with GET /api/files/{fileId}"
    fileId: ID
    hospitalId: ID
    hospitalName: String
    results: [LabResult!]!
  }

  type PrescriptionItem {
    id: ID!
    medicationId: ID!
    genericName: String!
    brandName: String
    form: String!
    strength: String
    dosage: String!
    frequency: String!
    route: String
    durationDays: Int
    quantity: Int!
    dispensedQuantity: Int!
    instructions: String
  }

  type Prescription {
    id: ID!
    "The code the patient shows at the pharmacy"
    publicCode: String!
    patientId: ID!
    doctorId: ID!
    doctorName: String!
    encounterId: ID
    "issued, partially_dispensed, dispensed, cancelled or expired"
    status: String!
    issuedAt: DateTime!
    expiresAt: DateTime!
    notes: String
    cancelledAt: DateTime
    cancelReason: String
    items: [PrescriptionItem!]!
    "True when the signed-in doctor wrote this prescription (only they can cancel it)"
    mine: Boolean!
    "The hospital of the visit it was written in, if any"
    hospitalName: String
    "Every handover at a pharmacy, oldest first"
    dispensations: [Dispensation!]!
  }

  type FileInfo {
    id: ID!
    originalName: String!
    mimeType: String!
    sizeBytes: Float!
    "labs or documents"
    category: RecordCategory!
    uploadedBy: String!
    createdAt: DateTime!
    "Relative URL; send the same Authorization header to download"
    downloadUrl: String!
  }

  """
  A patient's record. Each section is checked separately: a section you may not read
  resolves to null with a FORBIDDEN error (extensions.reason says why), and the rest still loads.
  Ask for accessibleSections first to request only what you can see. Every section read is audited.
  """
  type PatientRecord {
    patientId: ID!
    accessibleSections: [RecordCategory!]!
    "Doctors: when your emergency access to this record ends, if you are using it now"
    emergencyAccessUntil: DateTime
    demographics: Demographics
    encounters(paging: Paging): [Encounter!]
    diagnoses(paging: Paging): [Diagnosis!]
    allergies: [Allergy!]
    chronicConditions: [ChronicCondition!]
    labReports(paging: Paging): [LabReport!]
    prescriptions(paging: Paging): [Prescription!]
    documents(paging: Paging): [FileInfo!]
  }

  type PatientLookup {
    found: Boolean!
    patientId: ID
    hasAccount: Boolean
    "What you may read now; empty means ask the patient for consent (or use emergency access)."
    accessibleSections: [RecordCategory!]!
    "Only when you may read demographics"
    demographics: Demographics
    "Doctors: when your emergency access to this patient ends, if you are using it now"
    emergencyAccessUntil: DateTime
  }

  type SharedPatient {
    patientId: ID!
    sections: [RecordCategory!]!
    "Only when demographics are shared"
    displayName: String
    expiresAt: DateTime
  }

  input IntakeInput {
    "14-digit Egyptian National ID; birth date and gender are read from it"
    nationalId: String!
    firstName: String!
    lastName: String!
    phone: String
    bloodType: String
    governorate: String
    address: String
    emergencyContactName: String
    emergencyContactPhone: String
    emergencyContactRelation: String
    "Must be true: the patient agreed in person to be registered and to this provider keeping their record"
    consentAttested: Boolean!
    "Defaults to everything your role can read"
    consentScopes: [RecordCategory!]
    "Defaults to one year"
    consentExpiresAt: DateTime
    "Doctors only: register for this hospital (one you work at) instead of for yourself"
    hospitalId: ID
  }

  "Omitted fields are unchanged; null clears a field."
  input ContactDetailsInput {
    phone: String
    governorate: String
    address: String
    emergencyContactName: String
    emergencyContactPhone: String
    emergencyContactRelation: String
  }

  "Omitted fields are unchanged; null clears a field."
  input PatientDetailsInput {
    phone: String
    governorate: String
    address: String
    emergencyContactName: String
    emergencyContactPhone: String
    emergencyContactRelation: String
    bloodType: String
  }

  extend type Query {
    "The signed-in patient's own record."
    myRecord: PatientRecord!
    "Another person's record (doctors, hospital staff, pharmacists); sections follow consent."
    patientRecord(patientId: ID!): PatientRecord!
    "Exact lookup by National ID. Every search is audited."
    findPatient(nationalId: String!): PatientLookup!
    "Patients whose consent currently covers you, your hospital or your pharmacy."
    patientsSharedWithMe: [SharedPatient!]!
  }

  extend type Mutation {
    "Register a patient who has no account yet, recording their in-person consent."
    registerPatientAtIntake(input: IntakeInput!): Demographics!
    "A patient updating their own contact details."
    updateMyProfile(input: ContactDetailsInput!): Demographics!
    "Hospital staff updating a patient's details (needs demographics consent)."
    updatePatientDemographics(patientId: ID!, input: PatientDetailsInput!): Demographics!
  }
`;

type Ctx = GraphQLContext;
interface RecordRoot {
  patientId: string;
}
type PagingArgs = { paging?: { limit?: number; offset?: number } };
const page = (a: PagingArgs) => parseInput(pagingSchema, a.paging ?? {});

/** Section resolver: checks access for this one section, audits it, loads it. */
const section =
  <T>(category: RecordCategory, load: (patientId: string, a: PagingArgs) => Promise<T>) =>
  async (root: RecordRoot, a: PagingArgs, ctx: Ctx) =>
    read.readSection(await caller(ctx), root.patientId, category, () => load(root.patientId, a));

export const recordsResolvers = {
  Query: {
    myRecord: async (_: unknown, __: unknown, ctx: Ctx): Promise<RecordRoot> => {
      const c = await caller(ctx, 'record:read_own');
      if (!c.actor.patientId) throw notFound('Your patient record');
      return { patientId: c.actor.patientId };
    },
    patientRecord: async (_: unknown, a: { patientId: string }, ctx: Ctx): Promise<RecordRoot> => {
      const c = await caller(ctx, 'record:read_patient', 'record:read_own');
      const patientId = parseInput(uuid('patient id'), a.patientId);
      if (c.actor.role === 'patient' && c.actor.patientId !== patientId) {
        throw new AppError('FORBIDDEN', 'You can only access your own record.', { reason: 'NOT_OWN_RECORD' });
      }
      if (!(await read.patientExists(patientId))) throw notFound('Patient');
      return { patientId };
    },
    findPatient: async (_: unknown, a: { nationalId: string }, ctx: Ctx) => {
      const c = await caller(ctx, 'patient:search');
      rateLimit(ctx, 'lookup');
      return patientsService.findPatientByNationalId(c, a.nationalId);
    },
    patientsSharedWithMe: async (_: unknown, __: unknown, ctx: Ctx) =>
      patientsService.sharedWithMe(await caller(ctx, 'record:read_patient')),
  },
  Mutation: {
    registerPatientAtIntake: async (_: unknown, a: { input: unknown }, ctx: Ctx) =>
      patientsService.registerPatientAtIntake(await caller(ctx, 'patient:register'), a.input),
    updateMyProfile: async (_: unknown, a: { input: unknown }, ctx: Ctx) =>
      patientsService.updateMyProfile(await caller(ctx, 'record:read_own'), a.input),
    updatePatientDemographics: async (_: unknown, a: { patientId: string; input: unknown }, ctx: Ctx) =>
      patientsService.updatePatientDemographics(await caller(ctx, 'patient:register'), a.patientId, a.input),
  },
  PatientRecord: {
    accessibleSections: async (root: RecordRoot, _: unknown, ctx: Ctx) => {
      const c = await caller(ctx);
      const sections = await readableCategories(c.actor, root.patientId);
      return RECORD_CATEGORIES.filter((s) => sections.includes(s));
    },
    emergencyAccessUntil: async (root: RecordRoot, _: unknown, ctx: Ctx) => activeBreakGlassUntil((await caller(ctx)).actor, root.patientId),
    demographics: section('demographics', (id) => read.loadDemographics(id)),
    encounters: section('encounters', (id, a) => read.loadEncounters(id, page(a))),
    diagnoses: section('diagnoses', (id, a) => read.loadDiagnoses(id, page(a))),
    allergies: section('allergies', (id) => read.loadAllergies(id)),
    chronicConditions: section('chronic_conditions', (id) => read.loadChronicConditions(id)),
    labReports: section('labs', (id, a) => read.loadLabReports(id, page(a))),
    prescriptions: section('prescriptions', (id, a) => read.loadPrescriptions({ patientId: id }, page(a))),
    documents: section('documents', (id, a) => read.loadDocuments(id, page(a))),
  },
  PatientLookup: {
    emergencyAccessUntil: async (root: { patientId: string | null }, _: unknown, ctx: Ctx) =>
      root.patientId ? activeBreakGlassUntil((await caller(ctx)).actor, root.patientId) : null,
  },
  Diagnosis: {
    mine: async (root: { doctorId: string }, _: unknown, ctx: Ctx) => (await ctx.actor()).doctorId === root.doctorId,
  },
  Prescription: {
    mine: async (root: { doctorId: string }, _: unknown, ctx: Ctx) => (await ctx.actor()).doctorId === root.doctorId,
    dispensations: async (root: { handovers?: Handover[] }, _: unknown, ctx: Ctx) => {
      const { pharmacyId } = await ctx.actor();
      return (root.handovers ?? []).map((h) => {
        const ours = pharmacyId !== null && h.pharmacyId === pharmacyId;
        // Another pharmacy's staff and notes are not shown; the pharmacy and what it gave are.
        return { ...h, byYourPharmacy: ours, dispensedBy: ours ? h.dispensedBy : null, notes: ours ? h.notes : null };
      });
    },
  },
  FileInfo: {
    downloadUrl: (f: { id: string }) => `/api/files/${f.id}`,
  },
};
