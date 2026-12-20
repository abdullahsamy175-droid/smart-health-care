import { useQuery } from '@apollo/client/react';
import { FlaskConical } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import type { HospitalLabOrdersQuery as OrdersResult } from '../../gql/graphql';
import { HospitalLabOrdersQuery } from '../../hospital/documents';
import { useArrivalNotice } from '../../hospital/useArrivalNotice';
import { useMyHospital } from '../../hospital/useMyHospital';
import { formatDate, formatTime } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { ButtonLink } from '../../ui/Button';
import { DataTable, type Column } from '../../ui/Table';

type Order = OrdersResult['hospitalLabOrders'][number];

/** The lab's work list: tests ordered at this hospital that are waiting for results, oldest first. */
export function LabQueuePage() {
  const { t } = useTranslation();
  const hospital = useMyHospital();
  const [notice] = useArrivalNotice();
  const { data, loading, error, refetch } = useQuery(HospitalLabOrdersQuery, { fetchPolicy: 'cache-and-network' });
  const columns: Column<Order>[] = [
    {
      key: 'ordered',
      header: t('hospital.lab.columns.ordered'),
      cell: (r) => (
        <>
          {formatDate(r.labReport.orderedAt)}
          <span className="block text-sm text-ink-muted">{formatTime(r.labReport.orderedAt)}</span>
        </>
      ),
      sortValue: (r) => r.labReport.orderedAt,
      nowrap: true,
    },
    { key: 'patient', header: t('hospital.lab.columns.patient'), cell: (r) => (r.patientName ? <span className="font-medium">{r.patientName}</span> : <span className="text-ink-muted">{t('hospital.nameHidden')}</span>) },
    { key: 'test', header: t('hospital.lab.columns.test'), cell: (r) => r.labReport.testName },
    { key: 'by', header: t('hospital.lab.columns.orderedBy'), cell: (r) => r.orderedBy ?? '—' },
    { key: 'status', header: t('hospital.lab.columns.status'), cell: (r) => <Badge tone="info">{t(`record.labStatus.${r.labReport.status}` as 'record.labStatus.ordered')}</Badge> },
    {
      key: 'action',
      header: t('hospital.lab.columns.action'),
      cell: (r) => (
        <ButtonLink
          size="sm"
          icon={FlaskConical}
          to={`/hospital/patients/${r.labReport.patientId}/results?order=${r.labReport.id}`}
          state={{ from: 'lab' }}
          aria-label={t('hospital.lab.enterResultsFor', { test: r.labReport.testName })}
        >
          {t('hospital.lab.enterResults')}
        </ButtonLink>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('hospital.lab.title')} description={t('hospital.lab.intro', { hospital: hospital.name })} />
      {notice && <Alert tone="success" title={notice} announce />}
      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <DataTable
          caption={t('hospital.lab.title')}
          captionHidden
          columns={columns}
          rows={data?.hospitalLabOrders ?? []}
          rowKey={(r) => r.labReport.id}
          loading={loading && !data}
          emptyMessage={t('hospital.lab.empty')}
          initialSort={{ key: 'ordered', direction: 'ascending' }}
          stackTitle="test"
        />
      )}
    </div>
  );
}
