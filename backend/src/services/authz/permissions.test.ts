import { describe, expect, it } from 'vitest';
import { AppError } from '../../graphql/errors.js';
import type { Role } from '../auth/tokens.js';
import { can, PERMISSIONS, permissionsFor, requirePermission, ROLE_PERMISSIONS } from './permissions.js';

/**
 * The approved role → permission matrix, written out independently of the implementation.
 * If this test fails, either the code or this table changed: update both (and docs/PERMISSIONS.md) on purpose.
 */
const EXPECTED: Record<Role, string[]> = {
  patient: [
    'access_log:read_own',
    'ai:symptom_check',
    'appointment:book_own',
    'consent:manage_own',
    'emergency_card:manage_own',
    'record:read_own',
    'reminder:manage_own',
  ],
  doctor: [
    'ai:interaction_check',
    'ai:symptom_check',
    'allergy:record',
    'appointment:manage',
    'break_glass:invoke',
    'condition:record',
    'diagnosis:create',
    'encounter:create',
    'lab:order',
    'lab:upload_result',
    'patient:register',
    'patient:search',
    'prescription:cancel',
    'prescription:create',
    'record:read_patient',
  ],
  hospital_staff: [
    'appointment:manage',
    'encounter:create',
    'lab:upload_result',
    'patient:register',
    'patient:search',
    'record:read_patient',
  ],
  pharmacist: ['ai:interaction_check', 'prescription:dispense', 'prescription:view_by_code', 'record:read_patient'],
  admin: ['audit:read', 'break_glass:review', 'organization:manage', 'stats:read_anonymized', 'user:manage'],
};

const ROLES = Object.keys(EXPECTED) as Role[];

describe('role permission matrix', () => {
  it.each(ROLES)('%s has exactly the approved permissions', (role) => {
    expect([...ROLE_PERMISSIONS[role]].sort()).toEqual(EXPECTED[role]);
    expect(permissionsFor(role).sort()).toEqual(EXPECTED[role]);
  });

  it('checks every (role, permission) pair', () => {
    for (const role of ROLES) {
      for (const p of PERMISSIONS) {
        expect(can(role, p), `${role} / ${p}`).toBe(EXPECTED[role].includes(p));
      }
    }
  });

  it('every permission belongs to at least one role and no role lists a duplicate', () => {
    for (const p of PERMISSIONS) expect(ROLES.some((r) => can(r, p)), p).toBe(true);
    for (const r of ROLES) expect(new Set(ROLE_PERMISSIONS[r]).size).toBe(ROLE_PERMISSIONS[r].length);
  });

  it('admins get no clinical or patient-record permission (report §1.4)', () => {
    const clinical = PERMISSIONS.filter((p) => /^(record|encounter|diagnosis|allergy|condition|lab|prescription|patient):/.test(p));
    for (const p of clinical) expect(can('admin', p), p).toBe(false);
  });

  it('only doctors write diagnoses and prescriptions, only pharmacists dispense, only doctors break the glass', () => {
    for (const role of ROLES) {
      expect(can(role, 'diagnosis:create')).toBe(role === 'doctor');
      expect(can(role, 'prescription:create')).toBe(role === 'doctor');
      expect(can(role, 'prescription:dispense')).toBe(role === 'pharmacist');
      expect(can(role, 'break_glass:invoke')).toBe(role === 'doctor');
    }
  });

  it('patients can only read their own record', () => {
    expect(can('patient', 'record:read_own')).toBe(true);
    expect(can('patient', 'record:read_patient')).toBe(false);
    expect(can('patient', 'patient:search')).toBe(false);
  });
});

describe('requirePermission', () => {
  const auth = (role: Role) => ({ userId: 'u', sessionId: 's', role });

  it('passes when the role has the permission', () => {
    expect(() => requirePermission(auth('doctor'), 'prescription:create')).not.toThrow();
  });

  it('throws FORBIDDEN naming the permission otherwise', () => {
    try {
      requirePermission(auth('pharmacist'), 'prescription:create');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).extensions).toMatchObject({ code: 'FORBIDDEN', permission: 'prescription:create' });
    }
  });
});
