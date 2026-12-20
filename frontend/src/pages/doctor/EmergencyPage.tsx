import { useQuery } from '@apollo/client/react';
import { FolderOpen, Siren } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import { MyEmergencyAccessesQuery } from '../../doctor/documents';
import type { MyEmergencyAccessesQuery as Result } from '../../gql/graphql';
import { formatDateTime, formatTime } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button, ButtonLink } from '../../ui/Button';
import { DataTable, type Column } from '../../ui/Table';
import { BreakGlassDialog, type BreakGlassTarget } from './BreakGlassDialog';
import { PatientFinder } from '../../record/PatientFinder';

type Row = Result['myEmergencyAccesses'][number];

/** Emergency access: what the rules are, whose record, and the doctor's own past uses. */
export function EmergencyPage() {
  const { t } = useTranslation();
  const [target, setTarget] = useState<BreakGlassTarget | null>(null);
  const { data, loading, error, refetch } = useQuery(MyEmergencyAccessesQuery, { fetchPolicy: 'cache-and-network' });

  const review = (r: Row) => {
    if (!r.reviewOutcome) return <span className="text-ink-muted">{t('doctor.emergency.notReviewed')}</span>;
    const [outcome, ...note] = r.reviewOutcome.split(': ');
    const justified = outcome === 'justified';
    return (
      <>
        <Badge tone={justified ? 'success' : 'critical'}>{t(justified ? 'doctor.emergency.justified' : 'doctor.emergency.notJustified')}</Badge>
        {note.length > 0 && <p className="mt-1 text-sm text-ink-muted">{note.join(': ')}</p>}
      </>
    );
  };

  const columns: Column<Row>[] = [
    { key: 'when', header: t('doctor.emergency.columns.when'), cell: (r) => formatDateTime(r.startedAt), sortValue: (r) => r.startedAt, nowrap: true },
    {
      key: 'patient',
      header: t('doctor.emergency.columns.patient'),
      cell: (r) => (r.patientName ? <span className="font-medium">{r.patientName}</span> : <span className="text-ink-muted">{t('doctor.emergency.noLongerVisible')}</span>),
    },
    { key: 'reason', header: t('doctor.emergency.columns.reason'), cell: (r) => r.reason },
    {
      key: 'status',
      header: t('doctor.emergency.columns.status'),
      cell: (r) =>
        r.active ? (
          <div className="flex flex-col items-start gap-1.5">
            <Badge tone="critical">{t('doctor.emergency.activeUntil', { time: formatTime(r.expiresAt) })}</Badge>
            <ButtonLink size="sm" variant="secondary" icon={FolderOpen} to={`/doctor/patients/${r.patientId}`} aria-label={t('doctor.patients.openRecordOf', { name: r.patientName ?? '' })}>
              {t('doctor.patients.openRecord')}
            </ButtonLink>
          </div>
        ) : (
          t('doctor.emergency.ended')
        ),
    },
    { key: 'review', header: t('doctor.emergency.columns.review'), cell: review },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('doctor.emergency.title')} description={t('doctor.emergency.intro')} />

      <section aria-labelledby="emergency-find" className="flex flex-col gap-4 rounded-lg border border-critical-200 bg-surface p-5">
        <h2 id="emergency-find" className="text-lg font-semibold">
          {t('doctor.emergency.findHeading')}
        </h2>
        <p className="max-w-2xl text-ink-muted">{t('doctor.emergency.rules')}</p>
        <PatientFinder headingId="emergency-find" submitLabel={t('doctor.emergency.continue')}>
          {(lookup, nationalId) => {
            if (!lookup.found || !lookup.patientId) {
              return (
                <Alert tone="info" title={t('doctor.patients.notFound')}>
                  {t('doctor.patients.notFoundBody')}
                </Alert>
              );
            }
            const d = lookup.demographics;
            const name = d ? `${d.firstName} ${d.lastName}` : null;
            if (lookup.emergencyAccessUntil) {
              return (
                <Alert
                  tone="info"
                  title={t('doctor.emergency.alreadyOpen', { time: formatTime(lookup.emergencyAccessUntil) })}
                  action={
                    <ButtonLink size="sm" icon={FolderOpen} to={`/doctor/patients/${lookup.patientId}`}>
                      {t('doctor.patients.openRecord')}
                    </ButtonLink>
                  }
                />
              );
            }
            return (
              <div className="flex flex-col gap-3">
                {lookup.accessibleSections.length > 0 ? (
                  <Alert tone="info" title={t('doctor.emergency.alreadyShared')} />
                ) : (
                  <Alert tone="warning" title={t('doctor.patients.noAccess')} />
                )}
                <Button variant="danger" icon={Siren} className="self-start" onClick={() => setTarget({ patientId: lookup.patientId!, name, last4: nationalId.slice(-4) })}>
                  {t('doctor.emergency.title')}
                </Button>
              </div>
            );
          }}
        </PatientFinder>
      </section>

      <div className="flex flex-col gap-3">
        <h2 id="emergency-history" className="text-lg font-semibold">
          {t('doctor.emergency.historyHeading')}
        </h2>
        {error && !data ? (
          <PageError error={error} onRetry={() => void refetch()} />
        ) : (
          <DataTable
            caption={t('doctor.emergency.historyHeading')}
            captionHidden
            columns={columns}
            rows={data?.myEmergencyAccesses ?? []}
            rowKey={(r) => r.id}
            loading={loading && !data}
            emptyMessage={t('doctor.emergency.historyEmpty')}
            initialSort={{ key: 'when', direction: 'descending' }}
            stackTitle="patient"
          />
        )}
      </div>

      <BreakGlassDialog target={target} onClose={() => setTarget(null)} />
    </div>
  );
}
