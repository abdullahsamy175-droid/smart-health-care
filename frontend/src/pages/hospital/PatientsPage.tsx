import { useQuery } from '@apollo/client/react';
import { FolderOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import type { SharedWithMeQuery as SharedResult } from '../../gql/graphql';
import { useMyHospital } from '../../hospital/useMyHospital';
import { formatDate } from '../../lib/format';
import { SharedWithMeQuery } from '../../record/documents';
import { useSectionList } from '../../record/useSectionList';
import { ButtonLink } from '../../ui/Button';
import { DataTable, type Column } from '../../ui/Table';

type Shared = SharedResult['patientsSharedWithMe'][number];

/** Patients whose consent covers this hospital: registered here, or shared from their app. */
export function HospitalPatientsPage() {
  const { t } = useTranslation();
  const hospital = useMyHospital();
  const sectionList = useSectionList();
  const { data, loading, error, refetch } = useQuery(SharedWithMeQuery, { fetchPolicy: 'cache-and-network' });
  const rows = [...(data?.patientsSharedWithMe ?? [])].sort((a, b) => (a.displayName ?? '\uffff').localeCompare(b.displayName ?? '\uffff'));
  const columns: Column<Shared>[] = [
    {
      key: 'patient',
      header: t('hospital.patients.columns.patient'),
      cell: (r) => (r.displayName ? <span className="font-medium">{r.displayName}</span> : <span className="text-ink-muted">{t('hospital.nameHidden')}</span>),
      sortValue: (r) => r.displayName ?? '\uffff',
    },
    { key: 'sections', header: t('hospital.patients.columns.sections'), cell: (r) => sectionList(r.sections) },
    { key: 'until', header: t('hospital.patients.columns.until'), cell: (r) => (r.expiresAt ? formatDate(r.expiresAt) : t('hospital.patients.noEnd')), sortValue: (r) => r.expiresAt ?? '\uffff', nowrap: true },
    {
      key: 'record',
      header: t('hospital.patients.columns.record'),
      cell: (r) => (
        <ButtonLink size="sm" variant="secondary" icon={FolderOpen} to={`/hospital/patients/${r.patientId}`} aria-label={t('hospital.openRecordOf', { name: r.displayName ?? t('hospital.nameHidden') })}>
          {t('hospital.openRecord')}
        </ButtonLink>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('hospital.patients.title')} description={t('hospital.patients.intro', { hospital: hospital.name })} />
      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <DataTable caption={t('hospital.patients.title')} captionHidden columns={columns} rows={rows} rowKey={(r) => r.patientId} loading={loading && !data} emptyMessage={t('hospital.patients.empty')} stackTitle="patient" />
      )}
    </div>
  );
}
