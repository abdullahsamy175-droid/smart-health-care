import { useQuery } from '@apollo/client/react';
import { useTranslation } from 'react-i18next';
import { MyHospitalsQuery } from '../record/documents';

/** The hospital this staff member works at (staff belong to one); "your hospital" until it loads. */
export function useMyHospital() {
  const { t } = useTranslation();
  const { data } = useQuery(MyHospitalsQuery);
  const hospital = data?.myHospitals[0];
  return { id: hospital?.id ?? null, name: hospital?.name ?? t('hospital.yourHospital') };
}
