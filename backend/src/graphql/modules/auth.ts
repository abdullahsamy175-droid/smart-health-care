import * as authService from '../../services/auth/service.js';
import type { IssuedSession, RegisterPatientInput } from '../../services/auth/service.js';
import type { UserRow } from '../../services/auth/sessions.js';
import { permissionsFor } from '../../services/authz/permissions.js';
import { type GraphQLContext, rateLimit, requireAuth } from '../context.js';
import { clearRefreshCookie, readCookie, REFRESH_COOKIE, setRefreshCookie } from '../cookies.js';
import { unauthenticated } from '../errors.js';

export const authTypeDefs = /* GraphQL */ `
  enum Role {
    patient
    doctor
    hospital_staff
    pharmacist
    admin
  }

  enum AccountStatus {
    pending_verification
    active
    suspended
    deactivated
  }

  type User {
    id: ID!
    email: String!
    fullName: String!
    role: Role!
    status: AccountStatus!
    emailVerified: Boolean!
    createdAt: String!
    "What this user's role allows (for showing or hiding UI). The server still checks every request."
    permissions: [String!]!
  }

  """
  Returned on sign-in. Keep accessToken in memory and send it as "Authorization: Bearer <token>".
  The refresh token is set as an httpOnly cookie and is never in the response body.
  """
  type AuthPayload {
    accessToken: String!
    accessTokenExpiresAt: String!
    user: User!
  }

  type RegistrationResult {
    userId: ID!
    status: AccountStatus!
    message: String!
  }

  input RegisterPatientInput {
    "14-digit Egyptian National ID; spaces, dashes and Arabic digits are accepted"
    nationalId: String!
    email: String!
    phone: String
    "At least 10 characters with a letter and a number"
    password: String!
    firstName: String!
    lastName: String!
    "Must be true: permission to link records from all providers by National ID"
    consentToDataAggregation: Boolean!
  }

  extend type Query {
    "The signed-in user. Fails with UNAUTHENTICATED (extensions.reason says why) when not signed in."
    me: User!
  }

  type Mutation {
    registerPatient(input: RegisterPatientInput!): RegistrationResult!
    "Confirms the emailed 6-digit code, activates the account and signs in."
    verifyEmail(email: String!, code: String!): AuthPayload!
    "Sends a new code. Always true unless rate-limited, so it doesn't reveal which emails exist."
    resendVerificationCode(email: String!): Boolean!
    login(email: String!, password: String!): AuthPayload!
    "Uses the refresh cookie to issue a new access token and rotate the refresh token."
    refreshSession: AuthPayload!
    "Ends this session. Always true."
    logout: Boolean!
    "Ends every session of the signed-in user (all devices)."
    logoutAllSessions: Boolean!
    """
    For staff invited by an admin: confirms the emailed code, sets your own password and signs in.
    A new code can be requested with resendVerificationCode.
    """
    activateAccount(email: String!, code: String!, password: String!): AuthPayload!
    "Checks the current password, sets a new one and signs out every other session."
    changePassword(currentPassword: String!, newPassword: String!): Boolean!
  }
`;

export const toUser = (u: UserRow) => ({
  id: u.id,
  email: u.email,
  fullName: u.fullName,
  role: u.role,
  status: u.status,
  emailVerified: u.emailVerifiedAt !== null,
  createdAt: u.createdAt.toISOString(),
  permissions: permissionsFor(u.role),
});

function respondWithSession(ctx: GraphQLContext, issued: IssuedSession) {
  setRefreshCookie(ctx.res, issued.refreshToken, issued.refreshTokenExpiresAt);
  return {
    accessToken: issued.accessToken,
    accessTokenExpiresAt: issued.accessTokenExpiresAt.toISOString(),
    user: toUser(issued.user),
  };
}

export const authResolvers = {
  Query: {
    me: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const auth = requireAuth(ctx);
      const user = await authService.getUser(auth.userId);
      if (!user) throw unauthenticated('INVALID_TOKEN');
      return toUser(user);
    },
  },
  Mutation: {
    registerPatient: (_: unknown, { input }: { input: RegisterPatientInput }, ctx: GraphQLContext) => {
      rateLimit(ctx, 'signUp');
      return authService.registerPatient(input, ctx.meta);
    },

    verifyEmail: async (_: unknown, args: { email: string; code: string }, ctx: GraphQLContext) => {
      rateLimit(ctx, 'signIn');
      return respondWithSession(ctx, await authService.verifyEmail(args.email, args.code, ctx.meta));
    },

    resendVerificationCode: (_: unknown, args: { email: string }, ctx: GraphQLContext) => {
      rateLimit(ctx, 'signUp');
      return authService.resendVerificationCode(args.email);
    },

    login: async (_: unknown, args: { email: string; password: string }, ctx: GraphQLContext) => {
      rateLimit(ctx, 'signIn');
      return respondWithSession(ctx, await authService.login(args.email, args.password, ctx.meta));
    },

    refreshSession: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
      // Over the limit: refuse without clearing the cookie, so the session survives to retry.
      rateLimit(ctx, 'refresh');
      try {
        return respondWithSession(ctx, await authService.refresh(readCookie(ctx.req, REFRESH_COOKIE), ctx.meta));
      } catch (err) {
        clearRefreshCookie(ctx.res);
        throw err;
      }
    },

    logout: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
      await authService.logout(ctx.auth, readCookie(ctx.req, REFRESH_COOKIE), ctx.meta);
      clearRefreshCookie(ctx.res);
      return true;
    },

    activateAccount: async (_: unknown, a: { email: string; code: string; password: string }, ctx: GraphQLContext) => {
      rateLimit(ctx, 'signIn');
      return respondWithSession(ctx, await authService.activateAccount(a.email, a.code, a.password, ctx.meta));
    },

    changePassword: (_: unknown, a: { currentPassword: string; newPassword: string }, ctx: GraphQLContext) => {
      const auth = requireAuth(ctx);
      rateLimit(ctx, 'signIn');
      return authService.changePassword(auth, a.currentPassword, a.newPassword, ctx.meta);
    },

    logoutAllSessions: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const auth = requireAuth(ctx);
      await authService.logoutAll(auth, ctx.meta);
      clearRefreshCookie(ctx.res);
      return true;
    },
  },
};
