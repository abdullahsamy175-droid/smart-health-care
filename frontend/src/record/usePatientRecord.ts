import { useQuery } from '@apollo/client/react';
import type { RecordCategory } from '../gql/graphql';
import { PatientAccessQuery, PatientRecordQuery } from './documents';

/**
 * A patient's record as the signed-in doctor may see it now: first what they may see, then
 * only those sections (asking for the others would be refused and logged as an attempt).
 */
export function usePatientRecord(patientId: string) {
  const access = useQuery(PatientAccessQuery, { variables: { patientId }, fetchPolicy: 'network-only' });
  const sections = access.data?.patientRecord.accessibleSections ?? [];
  const has = (s: RecordCategory) => sections.includes(s);
  const record = useQuery(PatientRecordQuery, {
    variables: {
      patientId,
      demographics: has('demographics'),
      encounters: has('encounters'),
      diagnoses: has('diagnoses'),
      prescriptions: has('prescriptions'),
      labs: has('labs'),
      allergies: has('allergies'),
      conditions: has('chronic_conditions'),
      documents: has('documents'),
    },
    skip: !access.data || sections.length === 0,
    fetchPolicy: 'cache-and-network',
  });
  return { access, record, sections, has };
}
