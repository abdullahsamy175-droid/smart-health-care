import type { MockLink } from '@apollo/client/testing';
import { FindPatientQuery, PatientAccessQuery, PatientRecordQuery, SharedWithMeQuery } from '../doctor/documents';
import type { RecordCategory } from '../gql/graphql';
import { saraRecord } from './patient';

/*
 * What Dr Karim Fathy (cardiology, Nile Valley) sees in backend/src/seed/demo.ts.
 * Sara shares everything with Nile Valley and part with him; Youssef shares all but files with
 * Nile Valley; Mahmoud shares only with Delta University, so Dr Karim has no access to him.
 */

const ALL: RecordCategory[] = ['demographics', 'encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'];
export const SARA_NID = '29003140190127';
export const MAHMOUD_NID = '25801091290417';
export const SARA = 'patient-sara';
export const YOUSSEF = 'patient-youssef';
export const MAHMOUD = 'patient-mahmoud';

export const sharedWithKarimMock = (): MockLink.MockedResponse => ({
  request: { query: SharedWithMeQuery },
  result: {
    data: {
      patientsSharedWithMe: [
        { __typename: 'SharedPatient', patientId: SARA, displayName: 'Sara Ali', sections: ALL, expiresAt: null },
        { __typename: 'SharedPatient', patientId: YOUSSEF, displayName: 'Youssef Adel', sections: ALL.filter((s) => s !== 'documents'), expiresAt: null },
      ],
    },
  },
});

export function findMock(nationalId: string, found: 'sara' | 'mahmoud' | 'none'): MockLink.MockedResponse {
  const findPatient =
    found === 'none'
      ? { __typename: 'PatientLookup', found: false, patientId: null, hasAccount: null, accessibleSections: [], emergencyAccessUntil: null, demographics: null }
      : found === 'mahmoud'
        ? { __typename: 'PatientLookup', found: true, patientId: MAHMOUD, hasAccount: true, accessibleSections: [], emergencyAccessUntil: null, demographics: null }
        : {
            __typename: 'PatientLookup',
            found: true,
            patientId: SARA,
            hasAccount: true,
            accessibleSections: ALL,
            emergencyAccessUntil: null,
            demographics: { __typename: 'Demographics', patientId: SARA, firstName: 'Sara', lastName: 'Ali', dateOfBirth: '1990-03-14', gender: 'female', nationalIdMasked: '**********0127' },
          };
  return { request: { query: FindPatientQuery, variables: { nationalId } }, result: { data: { findPatient } } };
}

export function accessMock(patientId: string, sections: RecordCategory[], emergencyAccessUntil: string | null = null): MockLink.MockedResponse {
  return {
    request: { query: PatientAccessQuery, variables: { patientId } },
    result: {
      data: {
        patientRecord: { __typename: 'PatientRecord', patientId, accessibleSections: sections, emergencyAccessUntil },
        patientsSharedWithMe: sections.length && !emergencyAccessUntil ? [{ __typename: 'SharedPatient', patientId, expiresAt: null }] : [],
      },
    },
  };
}

const flags = (sections: RecordCategory[]) => ({
  demographics: sections.includes('demographics'),
  encounters: sections.includes('encounters'),
  diagnoses: sections.includes('diagnoses'),
  prescriptions: sections.includes('prescriptions'),
  labs: sections.includes('labs'),
  allergies: sections.includes('allergies'),
  conditions: sections.includes('chronic_conditions'),
  documents: sections.includes('documents'),
});

/** Sara's record as Dr Karim reads it: he wrote the paracetamol, Dr Amal everything else. */
export function saraForKarim() {
  const r = saraRecord().myRecord;
  return {
    __typename: 'PatientRecord',
    patientId: SARA,
    demographics: r.demographics,
    encounters: r.encounters,
    diagnoses: r.diagnoses!.map((d) => ({ ...d, mine: false })),
    prescriptions: r.prescriptions!.map((p) => ({ ...p, mine: p.id === 'rx-paracetamol' })),
    labReports: r.labReports,
    allergies: r.allergies,
    chronicConditions: r.chronicConditions,
    documents: r.documents,
  };
}

/** Only the sections in `sections` are in the result, as @include leaves the others out. */
export function recordMockFor(patientId: string, sections: RecordCategory[], full: Record<string, unknown>): MockLink.MockedResponse {
  const key: Record<RecordCategory, string> = {
    demographics: 'demographics',
    encounters: 'encounters',
    diagnoses: 'diagnoses',
    prescriptions: 'prescriptions',
    labs: 'labReports',
    allergies: 'allergies',
    chronic_conditions: 'chronicConditions',
    documents: 'documents',
  };
  const patientRecord: Record<string, unknown> = { __typename: 'PatientRecord', patientId };
  for (const s of sections) patientRecord[key[s]] = full[key[s]];
  return { request: { query: PatientRecordQuery, variables: { patientId, ...flags(sections) } }, result: { data: { patientRecord } } };
}

export const SARA_SECTIONS = ALL;
/** Youssef shares everything but files with Nile Valley. */
export const YOUSSEF_SECTIONS = ALL.filter((s) => s !== 'documents');
export function youssefForKarim() {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  return {
    __typename: 'PatientRecord',
    patientId: YOUSSEF,
    demographics: {
      __typename: 'Demographics',
      patientId: YOUSSEF,
      firstName: 'Youssef',
      lastName: 'Adel',
      dateOfBirth: '1985-07-02',
      gender: 'male',
      bloodType: 'unknown',
      governorate: null,
      address: null,
      phone: null,
      nationalIdMasked: '**********0217',
      hasAccount: true,
      emergencyContact: null,
      updatedAt: daysAgo(200),
    },
    encounters: [
      { __typename: 'Encounter', id: 'enc-y-karim', type: 'follow_up', occurredAt: daysAgo(14), chiefComplaint: 'Diabetes and blood pressure review', notes: null, doctorName: 'Dr Karim Fathy', hospitalName: 'Nile Valley General Hospital' },
    ],
    diagnoses: [
      { __typename: 'Diagnosis', id: 'dx-y-t2dm', encounterId: null, description: 'Type 2 diabetes mellitus without complications', icd10Code: 'E11.9', status: 'confirmed', diagnosedAt: daysAgo(200), doctorName: 'Dr Tarek Saleh', notes: null, mine: false, hospitalName: null },
    ],
    prescriptions: [],
    labReports: [],
    allergies: [],
    chronicConditions: [
      { __typename: 'ChronicCondition', id: 'cc-y-htn', conditionName: 'Essential hypertension', icd10Code: 'I10', diagnosedOn: daysAgo(400).slice(0, 10), isActive: true, notes: null },
    ],
  };
}
