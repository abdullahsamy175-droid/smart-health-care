import * as admin from '../../services/admin/service.js';
import { caller, type GraphQLContext } from '../context.js';
import { toUser } from './auth.js';

export const adminTypeDefs = /* GraphQL */ `
  input CreateHospitalInput {
    name: String!
    licenseNumber: String!
    governorate: String!
    city: String!
    address: String
    phone: String
    email: String
  }

  input CreatePharmacyInput {
    name: String!
    licenseNumber: String!
    governorate: String!
    city: String!
    address: String
    phone: String
  }

  input CreateMedicationInput {
    genericName: String!
    brandName: String
    "tablet, syrup, injection..."
    form: String!
    "e.g. 500 mg"
    strength: String
    atcCode: String
  }

  enum StaffRole {
    doctor
    hospital_staff
    pharmacist
    admin
  }

  """
  A new staff account. Fields needed per role:
  doctor: specialty, licenseNumber (hospitalIds optional);
  hospital_staff: hospitalId (jobTitle optional); pharmacist: pharmacyId (licenseNumber optional).
  """
  input CreateStaffAccountInput {
    role: StaffRole!
    email: String!
    fullName: String!
    phone: String
    specialty: String
    licenseNumber: String
    hospitalIds: [ID!]
    hospitalId: ID
    jobTitle: String
    pharmacyId: ID
  }

  enum SettableAccountStatus {
    active
    suspended
    deactivated
  }

  input UserFilter {
    role: Role
    status: AccountStatus
    "Matches email or name"
    search: String
    limit: Int
    offset: Int
  }

  "A staff account and where the person works. Patients are not staff accounts."
  type StaffAccount {
    id: ID!
    fullName: String!
    email: String!
    phone: String
    role: StaffRole!
    "pending_verification until the person activates the account with the emailed code."
    status: AccountStatus!
    createdAt: DateTime!
    lastLoginAt: DateTime
    "Doctors only"
    doctorId: ID
    specialty: String
    "Doctors and pharmacists"
    licenseNumber: String
    "Hospital staff only"
    jobTitle: String
    "A doctor's hospitals, or the hospital a staff member works at"
    hospitals: [Hospital!]!
    "A pharmacist's pharmacy"
    pharmacy: Pharmacy
  }

  input StaffFilter {
    role: StaffRole
    status: AccountStatus
    "Matches email or name"
    search: String
    limit: Int
    offset: Int
  }

  type BreakGlassAccess {
    id: ID!
    patientId: ID!
    "The doctor's user account (for finding what they opened in the audit trail)"
    doctorUserId: ID!
    doctorName: String!
    reason: String!
    startedAt: DateTime!
    expiresAt: DateTime!
    reviewedAt: DateTime
    "Outcome and notes as one string, e.g. 'justified: notes'. See outcome and reviewNotes."
    reviewOutcome: String
    outcome: BreakGlassOutcome
    reviewNotes: String
    reviewedByName: String
  }

  enum BreakGlassOutcome {
    justified
    not_justified
  }

  type AuditEvent {
    id: ID!
    occurredAt: DateTime!
    actorUserId: ID
    actorRole: Role
    "The person's name, when the event has one"
    actorName: String
    action: String!
    entityType: String!
    entityId: ID
    patientId: ID
    requestId: String
    ip: String
    details: JSON
    hash: String!
  }

  input AuditFilter {
    patientId: ID
    actorUserId: ID
    action: String
    from: DateTime
    to: DateTime
    limit: Int
    offset: Int
  }

  extend type Query {
    "Admins only (user:manage)."
    users(filter: UserFilter): [User!]!
    "Staff accounts with where they work (user:manage)."
    staffAccounts(filter: StaffFilter): [StaffAccount!]!
    "Emergency accesses to review (break_glass:review). Shows the stated reason, never clinical data."
    breakGlassAccesses(unreviewedOnly: Boolean = true, paging: Paging): [BreakGlassAccess!]!
    "The audit trail (audit:read)."
    auditEvents(filter: AuditFilter): [AuditEvent!]!
  }

  extend type Mutation {
    createHospital(input: CreateHospitalInput!): Hospital!
    createPharmacy(input: CreatePharmacyInput!): Pharmacy!
    createDepartment(hospitalId: ID!, name: String!): Department!
    createMedication(input: CreateMedicationInput!): Medication!
    "Creates the account and emails a code; the person sets their own password with activateAccount."
    createStaffAccount(input: CreateStaffAccountInput!): User!
    "Emails a new activation code to someone invited who has not activated yet."
    resendStaffInvitation(userId: ID!): Boolean!
    "Suspending or deactivating also signs the user out everywhere."
    setUserStatus(userId: ID!, status: SettableAccountStatus!): User!
    addDoctorToHospital(doctorId: ID!, hospitalId: ID!): Boolean!
    removeDoctorFromHospital(doctorId: ID!, hospitalId: ID!): Boolean!
    reviewBreakGlass(id: ID!, outcome: BreakGlassOutcome!, notes: String): BreakGlassAccess!
  }
`;

type Ctx = GraphQLContext;
type Args = Record<string, unknown>;

export const adminResolvers = {
  Query: {
    users: async (_: unknown, a: { filter?: unknown }, ctx: Ctx) => {
      await caller(ctx, 'user:manage');
      return (await admin.listUsers(a.filter)).map(toUser);
    },
    staffAccounts: async (_: unknown, a: { filter?: unknown }, ctx: Ctx) => {
      await caller(ctx, 'user:manage');
      return admin.listStaff(a.filter);
    },
    breakGlassAccesses: async (_: unknown, a: { unreviewedOnly?: boolean; paging?: Args }, ctx: Ctx) => {
      await caller(ctx, 'break_glass:review');
      return admin.listBreakGlass({ unreviewedOnly: a.unreviewedOnly ?? true, ...a.paging });
    },
    auditEvents: async (_: unknown, a: { filter?: unknown }, ctx: Ctx) => {
      await caller(ctx, 'audit:read');
      return admin.listAuditEvents(a.filter);
    },
  },
  Mutation: {
    createHospital: async (_: unknown, a: { input: Args }, ctx: Ctx) => admin.createHospital(await caller(ctx, 'organization:manage'), a.input),
    createPharmacy: async (_: unknown, a: { input: Args }, ctx: Ctx) => admin.createPharmacy(await caller(ctx, 'organization:manage'), a.input),
    createDepartment: async (_: unknown, a: Args, ctx: Ctx) => admin.createDepartment(await caller(ctx, 'organization:manage'), a),
    createMedication: async (_: unknown, a: { input: Args }, ctx: Ctx) => admin.createMedication(await caller(ctx, 'organization:manage'), a.input),
    createStaffAccount: async (_: unknown, a: { input: Args }, ctx: Ctx) =>
      toUser(await admin.createStaffAccount(await caller(ctx, 'user:manage'), a.input)),
    resendStaffInvitation: async (_: unknown, a: Args, ctx: Ctx) => admin.resendStaffInvitation(await caller(ctx, 'user:manage'), a),
    setUserStatus: async (_: unknown, a: Args, ctx: Ctx) => toUser(await admin.setUserStatus(await caller(ctx, 'user:manage'), a)),
    addDoctorToHospital: async (_: unknown, a: Args, ctx: Ctx) => admin.addDoctorToHospital(await caller(ctx, 'organization:manage'), a),
    removeDoctorFromHospital: async (_: unknown, a: Args, ctx: Ctx) => admin.removeDoctorFromHospital(await caller(ctx, 'organization:manage'), a),
    reviewBreakGlass: async (_: unknown, a: Args, ctx: Ctx) => admin.reviewBreakGlass(await caller(ctx, 'break_glass:review'), a),
  },
  BreakGlassAccess: {
    doctorUserId: (b: { userId: string }) => b.userId,
    outcome: (b: { reviewOutcome: string | null }) => b.reviewOutcome?.split(':')[0] ?? null,
    reviewNotes: (b: { reviewOutcome: string | null }) => {
      const i = b.reviewOutcome?.indexOf(':') ?? -1;
      return i < 0 ? null : b.reviewOutcome!.slice(i + 1).trim() || null;
    },
  },
};
