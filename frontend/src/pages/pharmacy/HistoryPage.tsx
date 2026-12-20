import { useQuery } from '@apollo/client/react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import type { PharmacyDispensationsQuery as Result } from '../../gql/graphql';
import { formatDateTime } from '../../lib/format';
import { PharmacyDispensationsQuery } from '../../pharmacy/documents';
import { PrescriptionCode, RX_TONE } from '../../record/prescriptions';
import { Badge } from '../../ui/Badge';
import { DataTable, type Column } from '../../ui/Table';

type Row = Result['pharmacyDispensations'][number];

/** The pharmacy's dispensing register: each handover, newest first. */
export function HistoryPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(PharmacyDispensationsQuery, { variables: { paging: { limit: 200 } }, fetchPolicy: 'cache-and-network' });

  const columns: Column<Row>[] = [
    { key: 'when', header: t('pharmacy.columns.when'), cell: (r) => formatDateTime(r.dispensedAt), sortValue: (r) => r.dispensedAt, nowrap: true },
    { key: 'patient', header: t('pharmacy.columns.patient'), cell: (r) => <span className="font-medium">{r.patientName}</span>, sortValue: (r) => r.patientName },
    { key: 'code', header: t('pharmacy.columns.code'), cell: (r) => <PrescriptionCode code={r.publicCode} /> },
    {
      key: 'given',
      header: t('pharmacy.columns.given'),
      cell: (r) => (
        <ul>
          {r.items.map((i) => (
            <li key={i.prescriptionItemId}>{t('pharmacy.givenLine', { medicine: [i.genericName, i.strength].filter(Boolean).join(' '), count: i.quantity })}</li>
          ))}
        </ul>
      ),
    },
    { key: 'by', header: t('pharmacy.columns.by'), cell: (r) => r.dispensedBy },
    {
      key: 'now',
      header: t('pharmacy.columns.now'),
      cell: (r) => <Badge tone={RX_TONE[r.prescriptionStatus]}>{t(`pharmacy.status.${r.prescriptionStatus}` as 'pharmacy.status.issued')}</Badge>,
    },
    { key: 'notes', header: t('pharmacy.columns.notes'), cell: (r) => r.notes ?? '' },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('pharmacy.historyTitle')} description={t('pharmacy.historyIntro')} />
      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <DataTable
          caption={t('pharmacy.historyCaption')}
          captionHidden
          columns={columns}
          rows={data?.pharmacyDispensations ?? []}
          rowKey={(r) => r.id}
          loading={loading && !data}
          emptyMessage={t('pharmacy.historyEmpty')}
          initialSort={{ key: 'when', direction: 'descending' }}
          stackTitle="patient"
        />
      )}
    </div>
  );
}
