import type { MockLink } from '@apollo/client/testing';
import { isDeepStrictEqual } from 'node:util';
import {
  AuditEventsQuery,
  BreakGlassAccessesQuery,
  FacilitiesQuery,
  PendingReviewsQuery,
  StaffAccountsQuery,
} from '../admin/documents';

/*
 * What Hana Mostafa (admin) sees in backend/src/seed/demo.ts. Ids are made up; `user-admin` is the
 * id test/auth.ts signs her in with, so the dialog knows her own account.
 */

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

const hospital = (id: string, name: string) => ({ __typename: 'Hospital' as const, id, name });
export const NILE = hospital('hospital-nile', 'Nile Valley General Hospital');
export const ALEX = hospital('hospital-alex', 'Alexandria Coastal Medical Center');
export const DELTA = hospital('hospital-delta', 'Delta University Hospital');

interface StaffRow {
  id: string;
  fullName: string;
  email: string;
  role: string;
  status?: string;
  hospitals?: (typeof NILE)[];
  [field: string]: unknown;
}
const staff = (s: StaffRow) => ({
  __typename: 'StaffAccount',
  phone: null,
  status: 'active',
  createdAt: daysAgo(1),
  lastLoginAt: null,
  doctorId: null,
  specialty: null,
  licenseNumber: null,
  jobTitle: null,
  hospitals: [],
  pharmacy: null,
  ...s,
});

export const KARIM = 'user-karim';
export const HANY = 'user-hany';

export function staffAccounts() {
  return [
    staff({ id: 'user-amal', fullName: 'Dr Amal Hassan', email: 'dr.amal@demo.test', role: 'doctor', doctorId: 'doctor-amal', specialty: 'Internal Medicine', licenseNumber: 'DOC-3001', hospitals: [DELTA, NILE] }),
    staff({ id: HANY, fullName: 'Dr Hany Samir', email: 'dr.hany@demo.test', role: 'doctor', status: 'pending_verification', doctorId: 'doctor-hany', specialty: 'Paediatrics', licenseNumber: 'DOC-3006', hospitals: [DELTA] }),
    staff({ id: KARIM, fullName: 'Dr Karim Fathy', email: 'dr.karim@demo.test', role: 'doctor', doctorId: 'doctor-karim', specialty: 'Cardiology', licenseNumber: 'DOC-3002', hospitals: [NILE], lastLoginAt: minutesAgo(20) }),
    staff({ id: 'user-tarek', fullName: 'Dr Tarek Saleh', email: 'dr.tarek@demo.test', role: 'doctor', doctorId: 'doctor-tarek', specialty: 'Endocrinology', licenseNumber: 'DOC-3004' }),
    staff({ id: 'user-admin', fullName: 'Hana Mostafa', email: 'admin@demo.test', role: 'admin', lastLoginAt: minutesAgo(5) }),
    staff({ id: 'user-mona', fullName: 'Mona Records', email: 'mona.records@demo.test', role: 'hospital_staff', jobTitle: 'Medical records officer', hospitals: [NILE] }),
    staff({ id: 'user-omar', fullName: 'Omar Farouk', email: 'omar.pharm@demo.test', role: 'pharmacist', licenseNumber: 'PHA-4001', pharmacy: { __typename: 'Pharmacy', id: 'pharmacy-lotus', name: 'Lotus Pharmacy' } }),
  ];
}

type Staff = ReturnType<typeof staffAccounts>[number];
export const staffMock = (change: (list: Staff[]) => Staff[] = (l) => l): MockLink.MockedResponse => ({
  request: { query: StaffAccountsQuery },
  result: { data: { staffAccounts: change(staffAccounts()) } },
});
export const pendingReviewsMock = (count = 1): MockLink.MockedResponse => ({
  request: { query: PendingReviewsQuery },
  result: { data: { breakGlassAccesses: Array.from({ length: count }, (_, i) => ({ __typename: 'BreakGlassAccess', id: `bg-${i}` })) } },
  maxUsageCount: 5,
});

export function facilitiesMock(extraDepartment?: string, maxUsageCount = 3): MockLink.MockedResponse {
  const dept = (id: string, name: string) => ({ __typename: 'Department', id, name });
  const h = (base: typeof NILE, licenseNumber: string, governorate: string, city: string, address: string, departments: string[]) => ({
    ...base,
    licenseNumber,
    governorate,
    city,
    address,
    phone: null,
    email: null,
    departments: departments.map((d) => dept(`${base.id}-${d}`, d)),
  });
  const p = (id: string, name: string, licenseNumber: string, governorate: string, city: string) => ({ __typename: 'Pharmacy', id, name, licenseNumber, governorate, city, address: null, phone: null });
  return {
    request: { query: FacilitiesQuery },
    result: {
      data: {
        hospitals: [
          h(ALEX, 'HOS-1002', 'Alexandria', 'Alexandria', '45 Port Said St, Sporting', ['Emergency', 'Endocrinology', 'Family Medicine']),
          h(DELTA, 'HOS-1003', 'Dakahlia', 'Mansoura', 'Gomhoreya St, Mansoura', ['Internal Medicine', 'Paediatrics', 'Pulmonology', ...(extraDepartment ? [extraDepartment] : [])]),
          h(NILE, 'HOS-1001', 'Cairo', 'Cairo', '12 Corniche St, Garden City', ['Cardiology', 'Emergency', 'Internal Medicine', 'Laboratory']),
        ],
        pharmacies: [p('pharmacy-lotus', 'Lotus Pharmacy', 'PH-2001', 'Cairo', 'Nasr City'), p('pharmacy-sea', 'Sea Breeze Pharmacy', 'PH-2002', 'Alexandria', 'Smouha')],
      },
    },
    maxUsageCount,
  };
}

export const FATMA = 'patient-fatma';
export const MAHMOUD = 'patient-mahmoud';
export function accessesMock(reviewKarim?: { outcome: string; notes: string }): MockLink.MockedResponse {
  return {
    request: { query: BreakGlassAccessesQuery },
    result: {
      data: {
        breakGlassAccesses: [
          {
            __typename: 'BreakGlassAccess',
            id: 'bg-karim',
            patientId: FATMA,
            doctorUserId: KARIM,
            doctorName: 'Dr Karim Fathy',
            reason: 'Fainted in the cardiology waiting area; need her current medicines and conditions.',
            startedAt: minutesAgo(10),
            expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
            reviewedAt: reviewKarim ? new Date().toISOString() : null,
            outcome: reviewKarim?.outcome ?? null,
            reviewNotes: reviewKarim?.notes ?? null,
            reviewedByName: reviewKarim ? 'Hana Mostafa' : null,
          },
          {
            __typename: 'BreakGlassAccess',
            id: 'bg-nour',
            patientId: MAHMOUD,
            doctorUserId: 'user-nour',
            doctorName: 'Dr Nour Ibrahim',
            reason: 'Brought in unconscious after a fall; need anticoagulant history before CT and possible surgery.',
            startedAt: daysAgo(1),
            expiresAt: new Date(Date.parse(daysAgo(1)) + 60 * 60_000).toISOString(),
            reviewedAt: daysAgo(1),
            outcome: 'justified',
            reviewNotes: 'Unconscious patient on anticoagulants; access appropriate.',
            reviewedByName: 'Hana Mostafa',
          },
        ],
      },
    },
  };
}

const event = (e: Record<string, unknown>) => ({ __typename: 'AuditEvent', entityId: null, patientId: null, details: null, actorUserId: null, actorRole: null, actorName: null, ...e });
/** Matches the audit query by the filter it sends (ignoring paging and unset fields). */
export function auditMock(filter: Record<string, unknown>, events: Record<string, unknown>[]): MockLink.MockedResponse {
  return {
    request: {
      query: AuditEventsQuery,
      variables: (v: Record<string, unknown>) => {
        const sent = Object.fromEntries(Object.entries(v.filter as Record<string, unknown>).filter(([k, val]) => val !== undefined && k !== 'limit' && k !== 'offset'));
        return isDeepStrictEqual(sent, filter);
      },
    },
    result: { data: { auditEvents: events.map(event) } },
  };
}

export const karimBreakGlass = {
  id: '412',
  occurredAt: minutesAgo(10),
  actorUserId: KARIM,
  actorRole: 'doctor',
  actorName: 'Dr Karim Fathy',
  action: 'break_glass',
  entityType: 'break_glass_access',
  patientId: FATMA,
  details: { durationMinutes: 30 },
};
export const karimRead = {
  id: '413',
  occurredAt: minutesAgo(9),
  actorUserId: KARIM,
  actorRole: 'doctor',
  actorName: 'Dr Karim Fathy',
  action: 'emergency_access',
  entityType: 'patient_record',
  patientId: FATMA,
  details: { section: 'prescriptions', basis: 'break_glass' },
};
export const failedSignIn = { id: '410', occurredAt: minutesAgo(30), action: 'login_failed', entityType: 'user', details: { reason: 'unknown_email' } };
export const hospitalCreated = { id: '12', occurredAt: daysAgo(1), actorUserId: 'user-admin', actorRole: 'admin', actorName: 'Hana Mostafa', action: 'create', entityType: 'hospital', details: { name: 'Nile Valley General Hospital' } };
