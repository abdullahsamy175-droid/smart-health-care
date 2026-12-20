import * as directory from '../../services/directory.js';
import { caller, type GraphQLContext, requireAuth } from '../context.js';

export const directoryTypeDefs = /* GraphQL */ `
  type Hospital {
    id: ID!
    name: String!
    licenseNumber: String!
    governorate: String!
    city: String!
    address: String
    phone: String
    email: String
    isActive: Boolean!
    departments: [Department!]!
  }

  type Department {
    id: ID!
    hospitalId: ID!
    name: String!
  }

  type Pharmacy {
    id: ID!
    name: String!
    licenseNumber: String!
    governorate: String!
    city: String!
    address: String
    phone: String
    isActive: Boolean!
  }

  type Doctor {
    id: ID!
    fullName: String!
    specialty: String!
    hospitals: [Hospital!]!
  }

  type Medication {
    id: ID!
    genericName: String!
    brandName: String
    form: String!
    strength: String
    atcCode: String
  }

  input DirectoryFilter {
    search: String
    limit: Int
    offset: Int
  }

  input DoctorFilter {
    search: String
    specialty: String
    hospitalId: ID
    limit: Int
    offset: Int
  }

  extend type Query {
    "Active hospitals (any signed-in user; used to choose who to share records with)."
    hospitals(filter: DirectoryFilter): [Hospital!]!
    pharmacies(filter: DirectoryFilter): [Pharmacy!]!
    doctors(filter: DoctorFilter): [Doctor!]!
    "The medicine catalogue."
    medications(filter: DirectoryFilter): [Medication!]!
    "The hospitals you work at (doctors and hospital staff); empty for everyone else."
    myHospitals: [Hospital!]!
  }
`;

type Ctx = GraphQLContext;
export const directoryResolvers = {
  Query: {
    hospitals: (_: unknown, a: { filter?: unknown }, ctx: Ctx) => (requireAuth(ctx), directory.listHospitals(a.filter)),
    pharmacies: (_: unknown, a: { filter?: unknown }, ctx: Ctx) => (requireAuth(ctx), directory.listPharmacies(a.filter)),
    doctors: (_: unknown, a: { filter?: unknown }, ctx: Ctx) => (requireAuth(ctx), directory.listDoctors(a.filter)),
    medications: (_: unknown, a: { filter?: unknown }, ctx: Ctx) => (requireAuth(ctx), directory.listMedications(a.filter)),
    myHospitals: async (_: unknown, __: unknown, ctx: Ctx) => directory.hospitalsByIds((await caller(ctx)).actor.hospitalIds),
  },
  Hospital: {
    departments: (h: { id: string }) => directory.departmentsOf(h.id),
  },
  Doctor: {
    hospitals: (d: { id: string }) => directory.hospitalsOfDoctor(d.id),
  },
};
