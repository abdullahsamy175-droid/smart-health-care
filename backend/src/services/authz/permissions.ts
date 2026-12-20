/**
 * Layer 1 of authorization: what each ROLE may do at all (RBAC).
 *
 * This says nothing about WHICH patient. Anything touching a specific patient's record must
 * also pass Layer 2, the consent policy (policy.ts). A permission here is necessary, never
 * sufficient, for patient data.
 */
import { AppError } from '../../graphql/errors.js';
import type { AuthInfo } from '../auth/sessions.js';
import type { Role } from '../auth/tokens.js';

export const PERMISSIONS = [
  // Patients and records
  'patient:register', // create a patient record for someone without an account (hospital intake)
  'patient:search', // look up a patient by National ID
  'record:read_own', // a patient reading their own record
  'record:read_patient', // reading another person's record (consent policy decides which parts)
  'encounter:create',
  'diagnosis:create',
  'allergy:record',
  'condition:record', // chronic conditions
  'lab:order',
  'lab:upload_result',
  // Prescriptions
  'prescription:create',
  'prescription:cancel',
  'prescription:view_by_code', // pharmacist looks up the prescription the patient presents
  'prescription:dispense',
  // Patient self-service
  'consent:manage_own',
  'emergency_card:manage_own',
  'appointment:book_own',
  'reminder:manage_own', // in-app medicine reminders
  'access_log:read_own', // "who looked at my record"
  // Clinical operations
  'appointment:manage',
  'break_glass:invoke',
  // AI
  'ai:symptom_check',
  'ai:interaction_check',
  // Administration (no access to clinical content)
  'user:manage',
  'organization:manage',
  'break_glass:review',
  'audit:read',
  'stats:read_anonymized',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** The role → permission matrix. Change it only together with docs/PERMISSIONS.md and the tests. */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  patient: [
    'record:read_own',
    'consent:manage_own',
    'emergency_card:manage_own',
    'appointment:book_own',
    'reminder:manage_own',
    'access_log:read_own',
    'ai:symptom_check',
  ],
  doctor: [
    'patient:search',
    'patient:register',
    'record:read_patient',
    'encounter:create',
    'diagnosis:create',
    'allergy:record',
    'condition:record',
    'lab:order',
    'lab:upload_result',
    'prescription:create',
    'prescription:cancel',
    'appointment:manage',
    'break_glass:invoke',
    'ai:symptom_check',
    'ai:interaction_check',
  ],
  hospital_staff: [
    'patient:search',
    'patient:register',
    'record:read_patient',
    'encounter:create',
    'lab:upload_result',
    'appointment:manage',
  ],
  pharmacist: ['record:read_patient', 'prescription:view_by_code', 'prescription:dispense', 'ai:interaction_check'],
  admin: ['user:manage', 'organization:manage', 'break_glass:review', 'audit:read', 'stats:read_anonymized'],
};

const lookup: Record<Role, ReadonlySet<Permission>> = {
  patient: new Set(ROLE_PERMISSIONS.patient),
  doctor: new Set(ROLE_PERMISSIONS.doctor),
  hospital_staff: new Set(ROLE_PERMISSIONS.hospital_staff),
  pharmacist: new Set(ROLE_PERMISSIONS.pharmacist),
  admin: new Set(ROLE_PERMISSIONS.admin),
};

export function can(role: Role, permission: Permission): boolean {
  return lookup[role]?.has(permission) ?? false;
}

export function permissionsFor(role: Role): Permission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

/** Throws FORBIDDEN unless the signed-in user's role has the permission. */
export function requirePermission(auth: AuthInfo, permission: Permission): void {
  if (!can(auth.role, permission)) {
    throw new AppError('FORBIDDEN', 'You do not have permission to do this.', { permission });
  }
}
