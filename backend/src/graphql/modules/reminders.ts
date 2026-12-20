import * as reminders from '../../services/reminders/service.js';
import { caller, type GraphQLContext } from '../context.js';

export const remindersTypeDefs = /* GraphQL */ `
  "An in-app reminder to take a prescribed medicine at set times each day."
  type MedicineReminder {
    id: ID!
    prescriptionItemId: ID!
    prescriptionId: ID!
    medicine: String!
    strength: String
    dosage: String!
    frequency: String!
    "Times of day, HH:MM, in timeZone"
    times: [String!]!
    timeZone: String!
    startsOn: String!
    "The course's last day; null when the prescription gives no number of days"
    endsOn: String
  }

  input SetReminderInput {
    "A medicine (prescription item) on one of your current prescriptions"
    prescriptionItemId: ID!
    "1 to 6 times of day, HH:MM"
    times: [String!]!
    "Where you are, such as Africa/Cairo"
    timeZone: String!
  }

  extend type Query {
    "Patients: your active medicine reminders."
    myReminders: [MedicineReminder!]!
  }

  extend type Mutation {
    "Patients: set (or change) the reminder times for a medicine."
    setReminder(input: SetReminderInput!): MedicineReminder!
    "Patients: stop a reminder."
    stopReminder(id: ID!): Boolean!
  }
`;

type Ctx = GraphQLContext;

export const remindersResolvers = {
  Query: {
    myReminders: async (_: unknown, __: unknown, ctx: Ctx) => reminders.myReminders(await caller(ctx, 'reminder:manage_own')),
  },
  Mutation: {
    setReminder: async (_: unknown, a: { input: unknown }, ctx: Ctx) => reminders.setReminder(await caller(ctx, 'reminder:manage_own'), a.input),
    stopReminder: async (_: unknown, a: { id: unknown }, ctx: Ctx) => reminders.stopReminder(await caller(ctx, 'reminder:manage_own'), a.id),
  },
};
