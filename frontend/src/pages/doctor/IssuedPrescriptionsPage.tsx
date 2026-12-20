import { useQuery } from '@apollo/client/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import { MyIssuedPrescriptionsQuery } from '../../doctor/documents';
import type { MyIssuedPrescriptionsQuery as Result } from '../../gql/graphql';
import { formatDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DataTable, type Column } from '../../ui/Table';
import { MedicineLines, PrescriptionCode, RX_TONE } from '../../record/prescriptions';
import { CancelPrescriptionDialog } from '../../record/RecordDialogs';

type Row = Result['myIssuedPrescriptions'][number];

/** Prescriptions this doctor wrote, for patients who still share their prescriptions. */
export function IssuedPrescriptionsPage() {
  const { t, i18n } = useTranslation();
  const { data, loading, error, refetch } = useQuery(MyIssuedPrescriptionsQuery, { fetchPolicy: 'cache-and-network' });
  const [cancelOf, setCancelOf] = useState<{ id: string; medicines: string } | null>(null);
  const [notice, setNotice] = useState<string>();
  const list = (items: string[]) => new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(items);

  const columns: Column<Row>[] = [
    { key: 'issued', header: t('doctor.record.issued'), cell: (r) => formatDate(r.prescription.issuedAt), sortValue: (r) => r.prescription.issuedAt, nowrap: true },
    {
      key: 'patient',
      header: t('doctor.issued.patient'),
      cell: (r) => (
        <Link to={`/doctor/patients/${r.prescription.patientId}`} className="font-medium text-id-800 underline underline-offset-4">
          {r.patientName ?? t('doctor.patients.nameHidden')}
        </Link>
      ),
    },
    { key: 'medicines', header: t('doctor.record.medicines'), cell: (r) => <MedicineLines items={r.prescription.items} /> },
    { key: 'code', header: t('doctor.record.code'), cell: (r) => <PrescriptionCode code={r.prescription.publicCode} /> },
    { key: 'status', header: t('record.columns.status'), cell: (r) => <Badge tone={RX_TONE[r.prescription.status]}>{t(`rx.status.${r.prescription.status}` as 'rx.status.issued')}</Badge> },
    {
      key: 'actions',
      header: t('record.columns.actions'),
      cell: (r) => {
        const medicines = list(r.prescription.items.map((i) => i.genericName));
        return r.prescription.status === 'issued' ? (
          <Button size="sm" variant="secondary" onClick={() => setCancelOf({ id: r.prescription.id, medicines })} aria-label={t('doctor.record.cancelRxOf', { medicines })}>
            {t('doctor.record.cancelRx')}
          </Button>
        ) : null;
      },
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('doctor.issued.title')} description={t('doctor.issued.intro')} />
      {notice && <Alert tone="success" title={notice} announce />}
      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <DataTable
          caption={t('doctor.issued.caption')}
          captionHidden
          columns={columns}
          rows={data?.myIssuedPrescriptions ?? []}
          rowKey={(r) => r.prescription.id}
          loading={loading && !data}
          emptyMessage={t('doctor.issued.empty')}
          initialSort={{ key: 'issued', direction: 'descending' }}
          stackTitle="patient"
        />
      )}
      <CancelPrescriptionDialog prescription={cancelOf} onClose={() => setCancelOf(null)} onSaved={setNotice} />
    </div>
  );
}
