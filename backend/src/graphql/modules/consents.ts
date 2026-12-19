import { listAccessLogForPatient } from '../../services/admin/service.js';
import * as consentsService from '../../services/consents/service.js';
import { listNotifications, markRead } from '../../services/notifications/index.js';
import { notFound, paging as pagingSchema, parseInput, uuid } from '../../services/shared/validation.js';
import { caller, type GraphQLContext, requireAuth } from '../context.js';
import { z } from 'zod';

export const consentsTypeDefs = /* GraphQL */ `
  enum GranteeType {
    doctor
    hospital
    pharmacy
  }

  type Consent {
    id: ID!
    granteeType: GranteeType!
    granteeId: ID!
    granteeName: String!
    scopes: [RecordCategory!]!
    "active, revoked or expired"
    status: String!
    grantedAt: DateTime!
    expiresAt: DateTime
    revokedAt: DateTime
    "False when a hospital or doctor recorded your in-person consent at registration"
    grantedByPatient: Boolean!
  }

  input GrantConsentInput {
    granteeType: GranteeType!
    "The doctor's, hospital's or pharmacy's id (from the doctors, hospitals or pharmacies queries)"
    granteeId: ID!
    scopes: [RecordCategory!]!
    "Leave empty for no end date; you can revoke at any time"
    expiresAt: DateTime
  }

  type EmergencyAccess {
    id: ID!
    patientId: ID!
    startedAt: DateTime!
    expiresAt: DateTime!
  }

  type AccessLogEntry {
    id: ID!
    occurredAt: DateTime!
    "read, create, update, break_glass, consent_granted, dispense..."
    action: String!
    entityType: String!
    "Which part of the record, when the entry is about a section"
    section: String
    "self, consent, break_glass or prescription_code"
    basis: String
    actorName: String
    actorRole: Role
  }

  type Notification {
    id: ID!
    "prescription, lab_result, appointment, consent, security or system"
    type: String!
    title: String!
    body: String!
    data: JSON
    readAt: DateTime
    createdAt: DateTime!
  }

  extend type Query {
    "The signed-in patient's consents."
    myConsents(includeInactive: Boolean = false): [Consent!]!
    "Who opened or changed my record, newest first (patients)."
    myAccessLog(paging: Paging): [AccessLogEntry!]!
    myNotifications(unreadOnly: Boolean = false, paging: Paging): [Notification!]!
  }

  extend type Mutation {
    grantConsent(input: GrantConsentInput!): Consent!
    "Takes effect on the grantee's next request."
    revokeConsent(id: ID!): Consent!
    """
    Doctors only: emergency access to a patient's record without consent, for durationMinutes
    (default 60, max 240). The reason is required, audited, shown to an admin for review, and the
    patient is notified.
    """
    breakGlass(patientId: ID!, reason: String!, durationMinutes: Int): EmergencyAccess!
    "Marks your own notifications as read; returns how many changed."
    markNotificationsRead(ids: [ID!]!): Int!
  }
`;

type Ctx = GraphQLContext;

export const consentsResolvers = {
  Query: {
    myConsents: async (_: unknown, a: { includeInactive?: boolean }, ctx: Ctx) => {
      const c = await caller(ctx, 'consent:manage_own');
      if (!c.actor.patientId) throw notFound('Your patient record');
      return consentsService.listConsents(c.actor.patientId, { includeInactive: a.includeInactive ?? false });
    },
    myAccessLog: async (_: unknown, a: { paging?: unknown }, ctx: Ctx) => {
      const c = await caller(ctx, 'access_log:read_own');
      if (!c.actor.patientId) throw notFound('Your patient record');
      const rows = await listAccessLogForPatient(c.actor.patientId, c.actor.userId, a.paging);
      return rows.map((r) => {
        const d = (r.details ?? {}) as Record<string, unknown>;
        return {
          ...r,
          section: typeof d.section === 'string' ? d.section : null,
          basis: typeof d.basis === 'string' ? d.basis : null,
        };
      });
    },
    myNotifications: async (_: unknown, a: { unreadOnly?: boolean; paging?: unknown }, ctx: Ctx) => {
      const auth = requireAuth(ctx);
      const p = parseInput(pagingSchema, a.paging ?? {});
      return listNotifications(auth.userId, { unreadOnly: a.unreadOnly ?? false, ...p });
    },
  },
  Mutation: {
    grantConsent: async (_: unknown, a: { input: unknown }, ctx: Ctx) =>
      consentsService.grantConsent(await caller(ctx, 'consent:manage_own'), a.input),
    revokeConsent: async (_: unknown, a: { id: string }, ctx: Ctx) =>
      consentsService.revokeConsent(await caller(ctx, 'consent:manage_own'), a.id),
    breakGlass: async (_: unknown, a: Record<string, unknown>, ctx: Ctx) =>
      consentsService.invokeBreakGlass(await caller(ctx, 'break_glass:invoke'), {
        ...a,
        durationMinutes: a.durationMinutes ?? undefined,
      }),
    markNotificationsRead: async (_: unknown, a: { ids: string[] }, ctx: Ctx) => {
      const auth = requireAuth(ctx);
      return markRead(auth.userId, parseInput(z.array(uuid('notification id')).max(200), a.ids));
    },
  },
};
