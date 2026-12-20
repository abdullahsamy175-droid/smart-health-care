import { describe, expect, it } from 'vitest';
import { maskInternalError } from './errors.js';

describe('maskInternalError (OWASP A10: mishandled exceptional conditions)', () => {
  const internal = {
    message: 'relation "patients" does not exist at /srv/app/dist/services/patients/service.js:42',
    path: ['patientRecord'],
    extensions: { code: 'INTERNAL_SERVER_ERROR', stacktrace: ['Error: relation ...', '    at Query.patientRecord'] },
  };

  it('replaces unexpected errors in production with a bare message', () => {
    const out = maskInternalError(internal, new Error('db'), true);
    expect(out).toEqual({ message: 'Internal server error', extensions: { code: 'INTERNAL_SERVER_ERROR' } });
    expect(JSON.stringify(out)).not.toMatch(/patients|srv|stacktrace/);
  });

  it('keeps the details in development, where they help', () => {
    expect(maskInternalError(internal, new Error('db'), false)).toBe(internal);
  });

  it('passes the app’s own errors through unchanged in production', () => {
    const forbidden = { message: 'You do not have permission to do this.', extensions: { code: 'FORBIDDEN', permission: 'audit:read' } };
    expect(maskInternalError(forbidden, undefined, true)).toBe(forbidden);
  });
});
