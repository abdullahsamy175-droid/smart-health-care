import * as clinical from '../../services/clinical/service.js';
import { caller, type GraphQLContext } from '../context.js';

export const clinicalTypeDefs = /* GraphQL */ `
  enum EncounterType {
    outpatient
    inpatient
    emergency
    telemedicine
    follow_up
  }

  enum DiagnosisStatus {
    provisional
    confirmed
    resolved
    ruled_out
  }

  enum AllergySeverity {
    mild
    moderate
    severe
    life_threatening
  }

  enum LabResultFlag {
    normal
    low
    high
    critical_low
    critical_high
    abnormal
  }

  input CreateEncounterInput {
    patientId: ID!
    type: EncounterType!
    "Defaults to now; cannot be in the future"
    occurredAt: DateTime
    chiefComplaint: String
    notes: String
    "The hospital's own record number"
    externalRef: String
    "Doctors: the hospital (one you work at) where the visit happened"
    hospitalId: ID
    "Hospital staff: the attending doctor, who must work at your hospital"
    doctorId: ID
  }

  input AddDiagnosisInput {
    patientId: ID!
    encounterId: ID
    "e.g. J45 or E11.9"
    icd10Code: String
    description: String!
    "Defaults to provisional"
    status: DiagnosisStatus
    diagnosedAt: DateTime
    notes: String
  }

  input RecordAllergyInput {
    patientId: ID!
    "Required unless medicationId is given"
    allergen: String
    "For drug allergies, so new prescriptions are checked against it"
    medicationId: ID
    reaction: String
    severity: AllergySeverity!
  }

  input AddChronicConditionInput {
    patientId: ID!
    conditionName: String!
    icd10Code: String
    "YYYY-MM-DD"
    diagnosedOn: String
    notes: String
  }

  input OrderLabInput {
    patientId: ID!
    testName: String!
    encounterId: ID
    hospitalId: ID
  }

  input LabResultInput {
    analyte: String!
    value: String!
    unit: String
    referenceRange: String
    flag: LabResultFlag
  }

  input RecordLabResultsInput {
    patientId: ID!
    "Completes this order; omit to file a report that was not ordered here (testName then required)"
    labReportId: ID
    testName: String
    encounterId: ID
    summary: String
    "Upload the PDF or image first (POST /api/files, category labs)"
    fileId: ID
    results: [LabResultInput!]
  }

  "A lab test waiting for results at your hospital."
  type LabOrder {
    labReport: LabReport!
    "Only when you may read the patient's personal details"
    patientName: String
    "The doctor who ordered it"
    orderedBy: String
  }

  extend type Query {
    """
    Hospital staff and doctors: tests ordered at your hospitals and not yet resulted, oldest
    first, for patients whose lab results you may read. Each patient shown is audited.
    """
    hospitalLabOrders: [LabOrder!]!
  }

  extend type Mutation {
    "Doctors and hospital staff (encounters write access)."
    createEncounter(input: CreateEncounterInput!): Encounter!
    "Doctors only."
    addDiagnosis(input: AddDiagnosisInput!): Diagnosis!
    "Only the doctor who made the diagnosis."
    updateDiagnosisStatus(id: ID!, status: DiagnosisStatus!, notes: String): Diagnosis!
    recordAllergy(input: RecordAllergyInput!): Allergy!
    addChronicCondition(input: AddChronicConditionInput!): ChronicCondition!
    orderLab(input: OrderLabInput!): LabReport!
    "Doctors and hospital staff. The patient is notified."
    recordLabResults(input: RecordLabResultsInput!): LabReport!
  }
`;

type Ctx = GraphQLContext;
type In = { input: unknown };

export const clinicalResolvers = {
  Query: {
    hospitalLabOrders: async (_: unknown, __: unknown, ctx: Ctx) => clinical.hospitalLabOrders(await caller(ctx, 'lab:upload_result')),
  },
  Mutation: {
    createEncounter: async (_: unknown, a: In, ctx: Ctx) => clinical.createEncounter(await caller(ctx, 'encounter:create'), a.input),
    addDiagnosis: async (_: unknown, a: In, ctx: Ctx) => clinical.addDiagnosis(await caller(ctx, 'diagnosis:create'), a.input),
    updateDiagnosisStatus: async (_: unknown, a: Record<string, unknown>, ctx: Ctx) =>
      clinical.updateDiagnosisStatus(await caller(ctx, 'diagnosis:create'), a),
    recordAllergy: async (_: unknown, a: In, ctx: Ctx) => clinical.recordAllergy(await caller(ctx, 'allergy:record'), a.input),
    addChronicCondition: async (_: unknown, a: In, ctx: Ctx) => clinical.addChronicCondition(await caller(ctx, 'condition:record'), a.input),
    orderLab: async (_: unknown, a: In, ctx: Ctx) => clinical.orderLab(await caller(ctx, 'lab:order'), a.input),
    recordLabResults: async (_: unknown, a: In, ctx: Ctx) => clinical.recordLabResults(await caller(ctx, 'lab:upload_result'), a.input),
  },
};
