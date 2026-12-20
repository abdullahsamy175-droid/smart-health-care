import * as rxService from '../../services/prescriptions/service.js';
import { caller, type GraphQLContext, rateLimit } from '../context.js';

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

  type DispensedItem {
    prescriptionItemId: ID!
    genericName: String!
    strength: String
    quantity: Int!
  }

  "One handover at a pharmacy."
  type Dispensation {
    id: ID!
    dispensedAt: DateTime!
    pharmacyName: String!
    "True when your pharmacy dispensed it"
    byYourPharmacy: Boolean!
    "The pharmacist's name, for your own pharmacy only"
    dispensedBy: String
    items: [DispensedItem!]!
    "For your own pharmacy only"
    notes: String
  }

  "What a pharmacist sees for a presented code: this prescription and nothing else of the record."
  type PharmacyPrescription {
    prescription: Prescription!
    patient: PharmacyPatient!
    "False means the contents changed after the doctor issued it: do not dispense."
    signatureValid: Boolean!
    "Allergies to medicines on this prescription only"
    allergyAlerts: [AllergyAlert!]!
    "Earlier handovers of this prescription, oldest first"
    dispensations: [Dispensation!]!
  }

  "A line of your pharmacy's dispensing register."
  type PharmacyDispensation {
    id: ID!
    dispensedAt: DateTime!
    dispensedBy: String!
    publicCode: String!
    patientName: String!
    "The prescription's status now"
    prescriptionStatus: String!
    items: [DispensedItem!]!
    notes: String
  }

  input DispenseItemInput {
    prescriptionItemId: ID!
    quantity: Int!
  }

  "A prescription the signed-in doctor wrote."
  type IssuedPrescription {
    prescription: Prescription!
    "Only when you may read the patient's personal details"
    patientName: String
  }

  extend type Query {
    """
    Doctors: prescriptions you wrote, newest first, for patients whose prescriptions you may
    still read. Each patient shown is audited.
    """
    myIssuedPrescriptions(paging: Paging): [IssuedPrescription!]!
    "Pharmacists: look up the prescription the patient presents. Every lookup is audited."
    prescriptionByCode(code: String!): PharmacyPrescription!
    "Pharmacists: your pharmacy's dispensing register, newest first. Viewing it is audited."
    pharmacyDispensations(paging: Paging): [PharmacyDispensation!]!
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
    myIssuedPrescriptions: async (_: unknown, a: { paging?: unknown }, ctx: Ctx) =>
      rxService.issuedByMe(await caller(ctx, 'prescription:create'), a.paging),
    prescriptionByCode: async (_: unknown, a: { code: string }, ctx: Ctx) => {
      const c = await caller(ctx, 'prescription:view_by_code');
      rateLimit(ctx, 'lookup');
      return rxService.prescriptionByCode(c, a.code);
    },
    pharmacyDispensations: async (_: unknown, a: { paging?: unknown }, ctx: Ctx) =>
      rxService.pharmacyDispensations(await caller(ctx, 'prescription:dispense'), a.paging),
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
