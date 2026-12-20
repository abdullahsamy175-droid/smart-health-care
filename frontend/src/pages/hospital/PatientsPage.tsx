import { useQuery } from '@apollo/client/react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import { useMyHospital } from '../../hospital/useMyHospital';
import { SharedWithMeQuery } from '../../record/documents';
import { SharedPatientsList } from '../../record/SharedPatientsList';

/** Patients whose consent covers this hospital: registered here, or shared from their app. */
export function HospitalPatientsPage() {
  const { t } = useTranslation();
  const hospital = useMyHospital();
  const { data, loading, error, refetch } = useQuery(SharedWithMeQuery, { fetchPolicy: 'cache-and-network' });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('hospital.patients.title')} description={t('hospital.patients.intro', { hospital: hospital.name })} />
      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <SharedPatientsList
          headingId="hospital-patients-heading"
          heading={t('hospital.patients.listHeading')}
          rows={data?.patientsSharedWithMe ?? []}
          loading={loading && !data}
          recordPath={(id) => `/hospital/patients/${id}`}
          openLabelOf={(name) => t('hospital.openRecordOf', { name })}
          nameHidden={t('hospital.nameHidden')}
          emptyMessage={t('hospital.patients.empty')}
          noMatchHint={t('hospital.patients.noMatchHint')}
        />
      )}
    </div>
  );
}
