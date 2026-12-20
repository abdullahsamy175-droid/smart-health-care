import { GraphQLError, type GraphQLFormattedError } from 'graphql';
import { logger } from '../lib/logger.js';

/**
 * Error codes the frontend can rely on (extensions.code). Messages are safe to show users
 * and never contain secrets, tokens or National IDs.
 */
export type AppErrorCode =
  | 'BAD_USER_INPUT'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_LOCKED'
  | 'ACCOUNT_DISABLED'
  | 'INVALID_CODE'
  | 'RATE_LIMITED'
  | 'REGISTRATION_FAILED'
  | 'NOT_FOUND'
  /** The request clashes with the current state (already exists, already dispensed, expired...). */
  | 'CONFLICT'
  /** A prescription raised a serious interaction warning; resend with overrideReason to proceed. */
  | 'INTERACTION_WARNING';

/** Why an authenticated request was refused; lets the client decide to refresh or re-login. */
export type AuthFailureReason =
  | 'MISSING_TOKEN'
  | 'INVALID_TOKEN'
  | 'TOKEN_EXPIRED'
  | 'SESSION_REVOKED'
  | 'SESSION_IDLE_TIMEOUT'
  | 'SESSION_EXPIRED'
  | 'ACCOUNT_DISABLED';

export class AppError extends GraphQLError {
  constructor(code: AppErrorCode, message: string, extra: Record<string, unknown> = {}) {
    super(message, { extensions: { code, ...extra } });
  }
}

export const unauthenticated = (reason: AuthFailureReason) =>
  new AppError('UNAUTHENTICATED', 'You need to sign in again.', { reason });

export const badInput = (message: string, field?: string) =>
  new AppError('BAD_USER_INPUT', message, field ? { field } : {});

/**
 * In production, an unexpected error reaches the client as "Internal server error" only: no
 * message, stack trace, SQL or file path (OWASP A10). The details go to the server log.
 * Errors the app raises on purpose (AppError codes) pass through unchanged.
 */
export function maskInternalError(formatted: GraphQLFormattedError, error: unknown, production: boolean): GraphQLFormattedError {
  if (production && formatted.extensions?.code === 'INTERNAL_SERVER_ERROR') {
    logger.error({ err: error }, 'Unhandled GraphQL error');
    return { message: 'Internal server error', extensions: { code: 'INTERNAL_SERVER_ERROR' } };
  }
  return formatted;
}
