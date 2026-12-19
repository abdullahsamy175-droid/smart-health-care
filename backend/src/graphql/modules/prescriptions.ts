import * as rxService from '../../services/prescriptions/service.js';
import { caller, type GraphQLContext } from '../context.js';

export const prescriptionsTypeDefs = /* GraphQL */ `
  type SafetyFinding {
    "drug_allergy, duplicate_in_prescription or duplicate_therapy"
    type: String!
    "none, minor, moderate, major or contraindicated"
    severity: String!
    medicationId: ID!
    medication: String!
    message: String!
  }

  type CreatePrescriptionResult {
    prescription: Prescription!
    "Warnings found by the safety check (moderate ones don't block; major ones needed overrideReason)"
    warnings: [SafetyFinding!]!
  }

  input PrescriptionItemInput {
    medicationId: ID!
    "e.g. 1 tablet"
    dosage: String!
    "e.g. every 8 hours"
    frequency: String!
    route: String
    durationDays: Int
    quantity: Int!
    instructions: String
  }

  input CreatePrescriptionInput {
    patientId: ID!
    encounterId: ID
    items: [PrescriptionItemInput!]!
    notes: String
    "1-90 days, default 30"
    validDays: Int
    """
    If the safety check finds a major or contraindicated problem, the request fails with
    INTERACTION_WARNING (extensions.findings). Resend with a reason to proceed; the override is audited.
    """
    overrideReason: String
  }

  type PharmacyPatient {
    firstName: String!
    lastName: String!
    age: Int!
    gender: String!
  }

  type AllergyAlert {
    medicationId: ID!
    medication: String!
    severity: String!
  }

  "What a pharmacist sees for a presented code: this prescription and nothing else of the record."
  type PharmacyPrescription {
    prescription: Prescription!
    patient: PharmacyPatient!
    "False means the contents changed after the doctor issued it: do not dispense."
    signatureValid: Boolean!
    "Allergies to medicines on this prescription only"
    allergyAlerts: [AllergyAlert!]!
  }

  input DispenseItemInput {
    prescriptionItemId: ID!
    quantity: Int!
  }

  extend type Query {
    "Pharmacists: look up the prescription the patient presents. Every lookup is audited."
    prescriptionByCode(code: String!): PharmacyPrescription!
  }

  extend type Mutation {
    "Doctors only; needs prescriptions write access to the patient."
    createPrescription(input: CreatePrescriptionInput!): CreatePrescriptionResult!
    "The prescribing doctor, before any of it is dispensed."
    cancelPrescription(id: ID!, reason: String!): Prescription!
    "Pharmacists: dispense all or part of a prescription."
    dispensePrescription(code: String!, items: [DispenseItemInput!]!, notes: String): PharmacyPrescription!
  }
`;

type Ctx = GraphQLContext;

export const prescriptionsResolvers = {
  Query: {
    prescriptionByCode: async (_: unknown, a: { code: string }, ctx: Ctx) =>
      rxService.prescriptionByCode(await caller(ctx, 'prescription:view_by_code'), a.code),
  },
  Mutation: {
    createPrescription: async (_: unknown, a: { input: unknown }, ctx: Ctx) =>
      rxService.createPrescription(await caller(ctx, 'prescription:create'), a.input),
    cancelPrescription: async (_: unknown, a: Record<string, unknown>, ctx: Ctx) =>
      rxService.cancelPrescription(await caller(ctx, 'prescription:cancel'), a),
    dispensePrescription: async (_: unknown, a: Record<string, unknown>, ctx: Ctx) =>
      rxService.dispensePrescription(await caller(ctx, 'prescription:dispense'), a),
  },
};
