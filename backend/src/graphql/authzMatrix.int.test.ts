/**
 * Phase 6.1 – the authorization matrix, checked through the real API.
 *
 * Every Query and Mutation in schema.graphql is called anonymously and as each of the five roles,
 * with arguments built from the schema itself (made-up ids, placeholder text). The table below is
 * the rule each operation must follow; docs/PERMISSIONS.md ("Operations") lists the same table.
 *
 *   - An operation that needs a permission: roles without it get FORBIDDEN naming that permission;
 *     roles with it get past the role check (the answer may still be NOT_FOUND, a consent refusal or
 *     an input error, because the ids are made up). Anonymous callers get UNAUTHENTICATED.
 *   - 'signedIn': any role, never anonymous. 'public': anyone. 'cookie': uses the refresh cookie.
 *   - Nothing may fail with INTERNAL_SERVER_ERROR, whatever the caller sends.
 *
 * Adding an operation to the schema without adding it here fails the first test, so a new
 * operation can't ship without a decided rule. Which parts of a record each role sees (layer 2)
 * is covered by policy.test.ts, policy.int.test.ts and records.int.test.ts.
 */
import { readFileSync } from 'node:fs';
import {
  buildSchema,
  getNamedType,
  isEnumType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isObjectType,
  type GraphQLField,
  type GraphQLInputType,
} from 'graphql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../services/auth/tokens.js';
import { can, type Permission } from '../services/authz/permissions.js';
import { buildWorld, type World } from '../test/fixtures.js';
import { resetDatabase, startTestServer, type GqlResult, type TestServer } from '../test/helpers.js';

type Rule = 'public' | 'cookie' | 'signedIn' | Permission | readonly Permission[];

/** The rule for every operation. Keep in step with docs/PERMISSIONS.md. */
export const OPERATION_RULES: Readonly<Record<string, Rule>> = {
  // Open to anyone: sign-in and sign-up, the health check and the emergency card (FR5.1).
  health: 'public',
  emergencyCard: 'public',
  login: 'public',
  registerPatient: 'public',
  verifyEmail: 'public',
  resendVerificationCode: 'public',
  activateAccount: 'public',
  refreshSession: 'cookie',
  logout: 'cookie',

  // Any signed-in user.
  me: 'signedIn',
  changePassword: 'signedIn',
  logoutAllSessions: 'signedIn',
  myNotifications: 'signedIn',
  markNotificationsRead: 'signedIn',
  hospitals: 'signedIn',
  pharmacies: 'signedIn',
  doctors: 'signedIn',
  medications: 'signedIn',
  myHospitals: 'signedIn',

  // Patients, about themselves.
  myRecord: 'record:read_own',
  updateMyProfile: 'record:read_own',
  myConsents: 'consent:manage_own',
  grantConsent: 'consent:manage_own',
  changeConsent: 'consent:manage_own',
  revokeConsent: 'consent:manage_own',
  myAccessLog: 'access_log:read_own',
  myEmergencyCard: 'emergency_card:manage_own',
  createEmergencyCard: 'emergency_card:manage_own',
  updateEmergencyCard: 'emergency_card:manage_own',
  revokeEmergencyCard: 'emergency_card:manage_own',
  myAppointments: 'appointment:book_own',
  requestAppointment: 'appointment:book_own',
  cancelMyAppointment: 'appointment:book_own',
  myReminders: 'reminder:manage_own',
  setReminder: 'reminder:manage_own',
  stopReminder: 'reminder:manage_own',

  // Someone's record: clinicians and pharmacists through consent; a patient only their own.
  patientRecord: ['record:read_patient', 'record:read_own'],
  patientsSharedWithMe: 'record:read_patient',
  findPatient: 'patient:search',
  registerPatientAtIntake: 'patient:register',
  updatePatientDemographics: 'patient:register',

  // Clinical writing.
  createEncounter: 'encounter:create',
  addDiagnosis: 'diagnosis:create',
  updateDiagnosisStatus: 'diagnosis:create',
  recordAllergy: 'allergy:record',
  addChronicCondition: 'condition:record',
  orderLab: 'lab:order',
  recordLabResults: 'lab:upload_result',
  hospitalLabOrders: 'lab:upload_result',
  createPrescription: 'prescription:create',
  myIssuedPrescriptions: 'prescription:create',
  cancelPrescription: 'prescription:cancel',
  breakGlass: 'break_glass:invoke',
  myEmergencyAccesses: 'break_glass:invoke',

  // Clinics' appointments.
  clinicAppointments: 'appointment:manage',
  confirmAppointment: 'appointment:manage',
  declineAppointment: 'appointment:manage',
  recordAppointmentOutcome: 'appointment:manage',

  // Pharmacies.
  prescriptionByCode: 'prescription:view_by_code',
  dispensePrescription: 'prescription:dispense',
  pharmacyDispensations: 'prescription:dispense',

  // Administration.
  users: 'user:manage',
  staffAccounts: 'user:manage',
  createStaffAccount: 'user:manage',
  resendStaffInvitation: 'user:manage',
  setUserStatus: 'user:manage',
  createHospital: 'organization:manage',
  createPharmacy: 'organization:manage',
  createDepartment: 'organization:manage',
  createMedication: 'organization:manage',
  addDoctorToHospital: 'organization:manage',
  removeDoctorFromHospital: 'organization:manage',
  breakGlassAccesses: 'break_glass:review',
  reviewBreakGlass: 'break_glass:review',
  auditEvents: 'audit:read',
  verifyAuditChain: 'audit:read',
};

const ROLES: Role[] = ['patient', 'doctor', 'hospital_staff', 'pharmacist', 'admin'];
const MADE_UP_ID = '00000000-0000-4000-8000-000000000000';

const schema = buildSchema(readFileSync(new URL('../../schema.graphql', import.meta.url), 'utf8'));

interface Operation {
  name: string;
  kind: 'query' | 'mutation';
  document: string;
  variables: Record<string, unknown>;
}

/** A value of the given input type that passes GraphQL's own type checks. */
function sample(type: GraphQLInputType): unknown {
  if (isNonNullType(type)) return sample(type.ofType);
  if (isListType(type)) return [sample(type.ofType)];
  if (isEnumType(type)) return type.getValues()[0]!.value;
  if (isInputObjectType(type)) {
    const out: Record<string, unknown> = {};
    for (const f of Object.values(type.getFields())) {
      if (isNonNullType(f.type) && f.defaultValue === undefined) out[f.name] = sample(f.type);
    }
    return out;
  }
  switch (type.name) {
    case 'ID':
      return MADE_UP_ID;
    case 'Int':
    case 'Float':
      return 1;
    case 'Boolean':
      return false;
    case 'DateTime':
      return new Date(Date.now() + 3 * 86_400_000).toISOString();
    case 'JSON':
      return {};
    default:
      return 'placeholder text';
  }
}

function toOperation(kind: Operation['kind'], field: GraphQLField<unknown, unknown>): Operation {
  const required = field.args.filter((a) => isNonNullType(a.type));
  const defs = required.map((a) => `$${a.name}: ${String(a.type)}`).join(', ');
  const args = required.map((a) => `${a.name}: $${a.name}`).join(', ');
  const selection = isObjectType(getNamedType(field.type)) ? ' { __typename }' : '';
  return {
    name: field.name,
    kind,
    document: `${kind} Check${defs ? `(${defs})` : ''} { ${field.name}${args ? `(${args})` : ''}${selection} }`,
    variables: Object.fromEntries(required.map((a) => [a.name, sample(a.type)])),
  };
}

// Signing out goes last (logoutAllSessions, then logout), so every other call has a live session.
const LAST: Record<string, number> = { logoutAllSessions: 1, logout: 2 };
const operations: Operation[] = [
  ...Object.values(schema.getQueryType()!.getFields()).map((f) => toOperation('query', f)),
  ...Object.values(schema.getMutationType()!.getFields()).map((f) => toOperation('mutation', f)),
].sort((a, b) => (LAST[a.name] ?? 0) - (LAST[b.name] ?? 0));

const code = (r: GqlResult) => r.errors?.[0]?.extensions?.code;
/** Refused by the role check (layer 1): FORBIDDEN that names the missing permission. */
const roleRefused = (r: GqlResult) => code(r) === 'FORBIDDEN' && typeof r.errors?.[0]?.extensions?.permission === 'string';

function allows(rule: Rule, role: Role): boolean {
  if (rule === 'public' || rule === 'cookie' || rule === 'signedIn') return true;
  const anyOf: readonly Permission[] = typeof rule === 'string' ? [rule as Permission] : rule;
  return anyOf.some((p) => can(role, p));
}

let api: TestServer;
let w: World;
beforeAll(async () => {
  api = await startTestServer();
  await resetDatabase();
  w = await buildWorld(api);
});
afterAll(async () => {
  await api.close();
});

const tokenFor = (role: Role) =>
  ({ patient: w.patient1, doctor: w.docA, hospital_staff: w.staff, pharmacist: w.pharm, admin: w.admin })[role].token;

describe('authorization matrix through the API', () => {
  it('every operation in the schema has a rule, and every rule an operation', () => {
    expect(operations.map((o) => o.name).sort()).toEqual(Object.keys(OPERATION_RULES).sort());
    expect(operations.length).toBeGreaterThan(70);
  });

  it('anonymous callers reach only the public operations', async () => {
    const problems: string[] = [];
    for (const op of operations) {
      const rule = OPERATION_RULES[op.name]!;
      const r = await api.gql(op.document, op.variables);
      if (code(r) === 'INTERNAL_SERVER_ERROR') problems.push(`${op.name}: internal error ${r.errors?.[0]?.message}`);
      else if (rule === 'public' && (code(r) === 'UNAUTHENTICATED' || code(r) === 'FORBIDDEN')) problems.push(`${op.name}: refused (${code(r)})`);
      else if (rule === 'cookie' && code(r) === 'FORBIDDEN') problems.push(`${op.name}: FORBIDDEN`);
      else if (rule !== 'public' && rule !== 'cookie' && code(r) !== 'UNAUTHENTICATED') problems.push(`${op.name}: expected UNAUTHENTICATED, got ${code(r) ?? 'data'}`);
    }
    expect(problems).toEqual([]);
  });

  it.each(ROLES)('%s: allowed exactly the operations the matrix gives the role', async (role) => {
    const token = tokenFor(role);
    const problems: string[] = [];
    let allowedCount = 0;
    for (const op of operations) {
      const rule = OPERATION_RULES[op.name]!;
      const r = await api.gql(op.document, op.variables, { token });
      if (code(r) === 'INTERNAL_SERVER_ERROR') {
        problems.push(`${op.name}: internal error ${r.errors?.[0]?.message}`);
      } else if (allows(rule, role)) {
        allowedCount++;
        if (roleRefused(r)) problems.push(`${op.name}: should be allowed, refused for ${String(r.errors?.[0]?.extensions?.permission)}`);
        else if (code(r) === 'UNAUTHENTICATED' && rule !== 'cookie') problems.push(`${op.name}: UNAUTHENTICATED with a valid session`);
      } else {
        const expected = typeof rule === 'string' ? rule : rule[0];
        if (!roleRefused(r)) problems.push(`${op.name}: should be FORBIDDEN, got ${code(r) ?? 'data'}`);
        else if (r.errors?.[0]?.extensions?.permission !== expected) problems.push(`${op.name}: refused for ${String(r.errors?.[0]?.extensions?.permission)}, expected ${expected}`);
      }
    }
    expect(problems).toEqual([]);
    // Every role can do something beyond signing in, and none can do everything.
    expect(allowedCount).toBeGreaterThan(19);
    expect(allowedCount).toBeLessThan(operations.length);
  });

  it('a token that was signed out is refused everywhere a session is needed', async () => {
    const token = tokenFor('doctor');
    // The previous test ran logoutAllSessions with this token as its last call.
    const r = await api.gql('{ me { id } }', {}, { token });
    expect(code(r)).toBe('UNAUTHENTICATED');
    expect(r.errors?.[0]?.extensions?.reason).toBe('SESSION_REVOKED');
  });
});
