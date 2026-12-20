import { CombinedGraphQLErrors } from '@apollo/client/errors';

/** What went wrong, as the API reports it (see backend/src/graphql/errors.ts for the codes). */
export interface AppErrorInfo {
  /** An AppErrorCode, or NETWORK when the server couldn't be reached. */
  code: string;
  /** The server's message: written for people, safe to show. Empty for NETWORK. */
  message: string;
  /** For BAD_USER_INPUT: which input field it is about. */
  field?: string;
  reason?: string;
  /** Everything else the server attached (for INTERACTION_WARNING: findings, highestSeverity). */
  extensions: Record<string, unknown>;
}

export function readError(error: unknown): AppErrorInfo {
  if (CombinedGraphQLErrors.is(error)) {
    const first = error.errors[0];
    const ext = first?.extensions ?? {};
    return {
      code: typeof ext.code === 'string' ? ext.code : 'UNKNOWN',
      message: first?.message ?? '',
      field: typeof ext.field === 'string' ? ext.field : undefined,
      reason: typeof ext.reason === 'string' ? ext.reason : undefined,
      extensions: ext,
    };
  }
  return { code: 'NETWORK', message: '', extensions: {} };
}
