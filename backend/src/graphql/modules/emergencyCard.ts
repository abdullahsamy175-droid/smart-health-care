import { z } from 'zod';
import * as card from '../../services/emergencyCard/service.js';
import { parseInput } from '../../services/shared/validation.js';
import { caller, type GraphQLContext, rateLimit } from '../context.js';

export const emergencyCardTypeDefs = /* GraphQL */ `
  "What an emergency card shows when scanned."
  enum EmergencyCardField {
    "Name, age and sex"
    name_age
    blood_type
    "Current allergies and how severe they are"
    allergies
    "Current long-term conditions"
    conditions
    emergency_contact
  }

  "The signed-in patient's emergency QR card."
  type EmergencyCard {
    id: ID!
    shows: [EmergencyCardField!]!
    createdAt: DateTime!
    "When it was last scanned"
    lastUsedAt: DateTime
    "Goes in the QR (the web app's /emergency#<token> page). Anyone holding it can open the card."
    token: String!
  }

  type EmergencyCardAllergy {
    name: String!
    "mild, moderate, severe or life_threatening"
    severity: String!
    reaction: String
  }

  type EmergencyCardCondition {
    name: String!
    icd10Code: String
  }

  "What a scan shows. A field the patient chose not to show is null; shows lists what they chose."
  type EmergencyCardView {
    shows: [EmergencyCardField!]!
    firstName: String
    lastName: String
    age: Int
    gender: String
    bloodType: String
    allergies: [EmergencyCardAllergy!]
    conditions: [EmergencyCardCondition!]
    emergencyContact: EmergencyContact
  }

  extend type Query {
    "Patients: your emergency card, or null when it is off."
    myEmergencyCard: EmergencyCard
    """
    Anyone, signed in or not: the emergency card for a scanned QR token, or null when the token is
    unknown, replaced or turned off. Each scan is audited and the patient is told.
    """
    emergencyCard(token: String!): EmergencyCardView
  }

  extend type Mutation {
    "Patients: turn the card on, or replace it (the old QR stops working)."
    createEmergencyCard(shows: [EmergencyCardField!]!): EmergencyCard!
    "Patients: change what the card shows; the QR stays the same."
    updateEmergencyCard(shows: [EmergencyCardField!]!): EmergencyCard!
    "Patients: turn the card off. Returns false if it was already off."
    revokeEmergencyCard: Boolean!
  }
`;

type Ctx = GraphQLContext;

export const emergencyCardResolvers = {
  Query: {
    myEmergencyCard: async (_: unknown, __: unknown, ctx: Ctx) => card.myEmergencyCard(await caller(ctx, 'emergency_card:manage_own')),
    emergencyCard: (_: unknown, a: { token: unknown }, ctx: Ctx) => {
      // Guessing a token is hopeless (256 bits), but each try costs a database lookup.
      rateLimit(ctx, 'emergencyCard');
      return card.scanEmergencyCard(parseInput(z.string().max(200), a.token), ctx.meta, ctx.auth ? { userId: ctx.auth.userId, role: ctx.auth.role } : null);
    },
  },
  Mutation: {
    createEmergencyCard: async (_: unknown, a: { shows: unknown }, ctx: Ctx) => card.createEmergencyCard(await caller(ctx, 'emergency_card:manage_own'), a),
    updateEmergencyCard: async (_: unknown, a: { shows: unknown }, ctx: Ctx) => card.updateEmergencyCard(await caller(ctx, 'emergency_card:manage_own'), a),
    revokeEmergencyCard: async (_: unknown, __: unknown, ctx: Ctx) => card.revokeEmergencyCard(await caller(ctx, 'emergency_card:manage_own')),
  },
};
