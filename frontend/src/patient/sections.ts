import type { GranteeType, RecordCategory } from '../gql/graphql';

/** The parts of a record, in the order people meet them. */
export const SECTIONS: RecordCategory[] = ['demographics', 'encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'];

/**
 * What sharing with each kind of recipient can actually show (backend READ_CAP): a pharmacy's
 * staff can only ever read personal details and prescriptions, so offering more would mislead.
 * A hospital covers its doctors as well as its staff, so every section can matter.
 */
export function sectionsFor(type: GranteeType): RecordCategory[] {
  return type === 'pharmacy' ? ['demographics', 'prescriptions'] : SECTIONS;
}

/** Keep a list of sections in the standard order. */
export const inOrder = (sections: readonly RecordCategory[]) => SECTIONS.filter((s) => sections.includes(s));
