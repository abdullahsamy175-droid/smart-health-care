import { useTranslation } from 'react-i18next';
import type { RecordCategory } from '../gql/graphql';
import { inOrder } from '../patient/sections';

/** "Personal details, Visits and Diagnoses", in the standard order. */
export function useSectionList() {
  const { t, i18n } = useTranslation();
  return (sections: readonly RecordCategory[]) => new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(inOrder(sections).map((s) => t(`sections.${s}`)));
}
