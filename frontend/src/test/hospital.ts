import type { MockLink } from '@apollo/client/testing';
import { isDeepStrictEqual } from 'node:util';
import type { RecordCategory } from '../gql/graphql';
import { HospitalLabOrdersQuery, RecordLabResultsMutation, RegisterAtIntakeMutation } from '../hospital/documents';
import { HospitalDoctorsQuery, MyHospitalsQuery } from '../record/documents';
import { accessMock, recordMockFor, SARA } from './doctor';
import { saraRecord } from './patient';

/*
 * What Mona Records (records and intake, Nile Valley) sees in backend/src/seed/demo.ts. Hospital
 * staff can only ever see personal details, visits, lab results and files.
 */

export const NILE = 'hospital-nile';
export const STAFF_SECTIONS: RecordCategory[] = ['demographics', 'encounters', 'labs', 'documents'];
/** Not in the seed: a made-up ID in the seed's synthetic pattern, for someone registering at the desk. */
export const NEW_NID = '28807210195027';
export const NEW_PATIENT = 'patient-nadia';

export const myHospitalMock = (): MockLink.MockedResponse => ({
  request: { query: MyHospitalsQuery },
  result: { data: { myHospitals: [{ __typename: 'Hospital', id: NILE, name: 'Nile Valley General Hospital' }] } },
  maxUsageCount: 20,
});

export const nileDoctorsMock = (): MockLink.MockedResponse => ({
  request: { query: HospitalDoctorsQuery, variables: { hospitalId: NILE } },
  result: {
    data: {
      doctors: [
        { __typename: 'Doctor', id: 'doctor-amal', fullName: 'Dr Amal Hassan', specialty: 'Internal Medicine' },
        { __typename: 'Doctor', id: 'doctor-karim', fullName: 'Dr Karim Fathy', specialty: 'Cardiology' },
        { __typename: 'Doctor', id: 'doctor-nour', fullName: 'Dr Nour Ibrahim', specialty: 'Emergency Medicine' },
      ],
    },
  },
  maxUsageCount: 5,
});

/** Sara's record as Nile Valley's staff read it: only the sections their role can reach. */
export function saraForStaff() {
  const r = saraRecord().myRecord;
  return { __typename: 'PatientRecord', patientId: SARA, demographics: r.demographics, encounters: r.encounters, labReports: r.labReports, documents: r.documents };
}

export const saraAccessMock = () => ({ ...accessMock(SARA, STAFF_SECTIONS), maxUsageCount: 5 });
export const saraRecordMock = (record: Record<string, unknown> = saraForStaff()) => ({ ...recordMockFor(SARA, STAFF_SECTIONS, record), maxUsageCount: 5 });

const today = () => new Date().toISOString();

/** The lab's queue: the two tests the seed orders at Nile Valley. */
export function labOrdersMock(which: 'both' | 'ali' = 'both'): MockLink.MockedResponse {
  const sara = {
    __typename: 'LabOrder',
    patientName: 'Sara Ali',
    orderedBy: 'Dr Karim Fathy',
    labReport: { __typename: 'LabReport', id: 'lab-sara-cbc', patientId: SARA, testName: 'Complete blood count and thyroid function', status: 'ordered', orderedAt: today(), hospitalName: 'Nile Valley General Hospital' },
  };
  const ali = {
    __typename: 'LabOrder',
    patientName: 'Ali Mostafa',
    orderedBy: 'Dr Nour Ibrahim',
    labReport: { __typename: 'LabReport', id: 'lab-ali-troponin', patientId: 'patient-ali', testName: 'High-sensitivity troponin (repeat at 3 hours)', status: 'ordered', orderedAt: today(), hospitalName: 'Nile Valley General Hospital' },
  };
  return { request: { query: HospitalLabOrdersQuery }, result: { data: { hospitalLabOrders: which === 'both' ? [sara, ali] : [ali] } }, maxUsageCount: 5 };
}

export const emptyLabOrdersMock = (): MockLink.MockedResponse => ({ request: { query: HospitalLabOrdersQuery }, result: { data: { hospitalLabOrders: [] } } });

export function registerMock(expected: Record<string, unknown>): MockLink.MockedResponse {
  return {
    request: { query: RegisterAtIntakeMutation, variables: (v: Record<string, unknown>) => isDeepStrictEqual(v.input, expected) },
    result: { data: { registerPatientAtIntake: { __typename: 'Demographics', patientId: NEW_PATIENT, firstName: 'Nadia', lastName: 'Fawzy' } } },
  };
}

export function recordResultsMock(match: (input: Record<string, unknown>) => boolean, testName = 'Complete blood count and thyroid function'): MockLink.MockedResponse {
  return {
    request: { query: RecordLabResultsMutation, variables: (v: Record<string, unknown>) => match(v.input as Record<string, unknown>) },
    result: { data: { recordLabResults: { __typename: 'LabReport', id: 'lab-sara-cbc', testName, status: 'completed' } } },
  };
}
