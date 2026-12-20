import * as appts from '../../services/appointments/service.js';
import { caller, type GraphQLContext } from '../context.js';

export const appointmentsTypeDefs = /* GraphQL */ `
  enum AppointmentStatus {
    "Asked for by the patient, waiting for the clinic"
    requested
    confirmed
    completed
    cancelled
    "The patient didn't come"
    no_show
  }

  enum AppointmentOutcome {
    completed
    no_show
  }

  type Appointment {
    id: ID!
    status: AppointmentStatus!
    start: DateTime!
    end: DateTime!
    "The time the patient asked for (differs from start when the clinic chose another)"
    requestedStart: DateTime
    "The patient's reason"
    reason: String
    "The clinic's note: why the time changed, or why it was declined"
    responseNote: String
    "For a cancelled appointment: true if the patient cancelled, false if the clinic did"
    cancelledByPatient: Boolean
    patientId: ID!
    patientName: String!
    patientAge: Int!
    doctorId: ID!
    doctorName: String!
    doctorSpecialty: String!
    "Null for the doctor's own clinic"
    hospitalId: ID
    hospitalName: String
    createdAt: DateTime!
  }

  input RequestAppointmentInput {
    doctorId: ID!
    "One of the doctor's hospitals (from the doctors query), or null for the doctor's own clinic"
    hospitalId: ID
    "At least an hour from now and within 180 days; 30 minutes long"
    start: DateTime!
    reason: String!
  }

  input ConfirmAppointmentInput {
    "Leave empty to confirm the time the patient asked for"
    start: DateTime
    "Defaults to the current length (30 minutes for a request)"
    durationMinutes: Int
    "Required when the time differs from the one asked for; the patient sees it"
    note: String
  }

  extend type Query {
    "Patients: your appointments, latest first."
    myAppointments: [Appointment!]!
    """
    Doctors: your appointments. Hospital staff: those at your hospitals. Upcoming (default) lists
    requests waiting for a reply and what is booked from earlier today on; past lists what has started.
    """
    clinicAppointments(past: Boolean = false): [Appointment!]!
  }

  extend type Mutation {
    "Patients: ask a doctor for an appointment (at most 3 requests waiting at once)."
    requestAppointment(input: RequestAppointmentInput!): Appointment!
    "Patients: cancel one of your upcoming appointments."
    cancelMyAppointment(id: ID!): Appointment!
    "Clinics: confirm a request (at its time or another), or move a confirmed appointment."
    confirmAppointment(id: ID!, input: ConfirmAppointmentInput): Appointment!
    "Clinics: decline a request or cancel a confirmed appointment, with a note for the patient."
    declineAppointment(id: ID!, note: String!): Appointment!
    "Clinics: after it starts, mark a confirmed appointment done or missed."
    recordAppointmentOutcome(id: ID!, outcome: AppointmentOutcome!): Appointment!
  }
`;

type Ctx = GraphQLContext;

export const appointmentsResolvers = {
  Query: {
    myAppointments: async (_: unknown, __: unknown, ctx: Ctx) => appts.myAppointments(await caller(ctx, 'appointment:book_own')),
    clinicAppointments: async (_: unknown, a: { past?: boolean | null }, ctx: Ctx) => appts.clinicAppointments(await caller(ctx, 'appointment:manage'), a.past ?? false),
  },
  Mutation: {
    requestAppointment: async (_: unknown, a: { input: unknown }, ctx: Ctx) => appts.requestAppointment(await caller(ctx, 'appointment:book_own'), a.input),
    cancelMyAppointment: async (_: unknown, a: { id: string }, ctx: Ctx) => appts.cancelMyAppointment(await caller(ctx, 'appointment:book_own'), a.id),
    confirmAppointment: async (_: unknown, a: { id: string; input?: unknown }, ctx: Ctx) => appts.confirmAppointment(await caller(ctx, 'appointment:manage'), a.id, a.input),
    declineAppointment: async (_: unknown, a: { id: string; note: unknown }, ctx: Ctx) => appts.declineAppointment(await caller(ctx, 'appointment:manage'), a.id, a.note),
    recordAppointmentOutcome: async (_: unknown, a: { id: string; outcome: unknown }, ctx: Ctx) =>
      appts.recordAppointmentOutcome(await caller(ctx, 'appointment:manage'), a.id, a.outcome),
  },
};
