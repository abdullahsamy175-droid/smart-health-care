import { useQuery } from '@apollo/client/react';
import { FolderOpen, Siren } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import { SharedWithMeQuery } from '../../doctor/documents';
import type { SharedWithMeQuery as SharedResult } from '../../gql/graphql';
import { formatDate, formatTime } from '../../lib/format';
import { useSectionList } from '../../record/useSectionList';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { ageOn } from '../../ui/IdentityBand';
import { DataTable, type Column } from '../../ui/Table';
import { BreakGlassDialog, type BreakGlassTarget } from './BreakGlassDialog';
import { PatientFinder, type Lookup } from '../../record/PatientFinder';

type Shared = SharedResult['patientsSharedWithMe'][number];

/** The doctor's home: find a patient by National ID, or open a record someone shares. */
export function PatientsPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const fromBar = (location.state as { nationalId?: string } | null)?.nationalId;
  const { data, loading, error, refetch } = useQuery(SharedWithMeQuery, { fetchPolicy: 'cache-and-network' });
  const [emergency, setEmergency] = useState<BreakGlassTarget | null>(null);
  const sectionList = useSectionList();

  const shared = [...(data?.patientsSharedWithMe ?? [])].sort((a, b) => (a.displayName ?? '\uffff').localeCompare(b.displayName ?? '\uffff'));
  const columns: Column<Shared>[] = [
    {
      key: 'patient',
      header: t('doctor.patients.columns.patient'),
      cell: (r) => (r.displayName ? <span className="font-medium">{r.displayName}</span> : <span className="text-ink-muted">{t('doctor.patients.nameHidden')}</span>),
      sortValue: (r) => r.displayName ?? '\uffff',
    },
    { key: 'sections', header: t('doctor.patients.columns.sections'), cell: (r) => sectionList(r.sections) },
    { key: 'until', header: t('doctor.patients.columns.until'), cell: (r) => (r.expiresAt ? formatDate(r.expiresAt) : t('doctor.patients.noEnd')), nowrap: true },
    {
      key: 'record',
      header: t('doctor.patients.columns.record'),
      cell: (r) => (
        <ButtonLink size="sm" variant="secondary" icon={FolderOpen} to={`/doctor/patients/${r.patientId}`} aria-label={t('doctor.patients.openRecordOf', { name: r.displayName ?? t('doctor.patients.nameHidden') })}>
          {t('doctor.patients.openRecord')}
        </ButtonLink>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('doctor.patients.title')} description={t('doctor.patients.intro')} />

      <section aria-labelledby="find-heading" className="rounded-lg border border-line bg-surface p-5">
        <h2 id="find-heading" className="mb-4 text-lg font-semibold">
          {t('doctor.patients.findHeading')}
        </h2>
        <PatientFinder key={location.key} headingId="find-heading" submitLabel={t('doctor.patients.find')} initialNationalId={fromBar}>
          {(lookup, nationalId) => <LookupResult lookup={lookup} nationalId={nationalId} onEmergency={setEmergency} />}
        </PatientFinder>
      </section>

      <div className="flex flex-col gap-3">
        <h2 id="shared-heading" className="text-lg font-semibold">
          {t('doctor.patients.sharedHeading')}
        </h2>
        {error && !data ? (
          <PageError error={error} onRetry={() => void refetch()} />
        ) : (
          <DataTable caption={t('doctor.patients.sharedHeading')} captionHidden columns={columns} rows={shared} rowKey={(r) => r.patientId} loading={loading && !data} emptyMessage={t('doctor.patients.sharedEmpty')} stackTitle="patient" />
        )}
      </div>

      <BreakGlassDialog target={emergency} onClose={() => setEmergency(null)} />
    </div>
  );
}

function LookupResult({ lookup, nationalId, onEmergency }: { lookup: Lookup; nationalId: string; onEmergency: (t: BreakGlassTarget) => void }) {
  const { t } = useTranslation();
  const sectionList = useSectionList();
  if (!lookup.found || !lookup.patientId) {
    return (
      <Alert tone="info" title={t('doctor.patients.notFound')}>
        {t('doctor.patients.notFoundBody')}
      </Alert>
    );
  }
  const d = lookup.demographics;
  const name = d ? `${d.firstName} ${d.lastName}` : null;
  if (lookup.accessibleSections.length === 0) {
    return (
      <Alert
        tone="warning"
        title={t('doctor.patients.noAccess')}
        action={
          <Button size="sm" variant="danger" icon={Siren} onClick={() => onEmergency({ patientId: lookup.patientId!, name, last4: nationalId.slice(-4) })}>
            {t('doctor.emergency.title')}
          </Button>
        }
      >
        {t('doctor.patients.noAccessBody')}
      </Alert>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-id-200 bg-id-50 px-4 py-3">
      <div className="min-w-0">
        <p className="text-lg font-semibold">{name ?? <span className="text-ink-muted">{t('doctor.patients.nameHidden')}</span>}</p>
        {d && (
          <p className="text-sm text-ink-muted">
            {t('patient.age', { count: ageOn(d.dateOfBirth) })} · {t(`sex.${d.gender === 'female' ? 'female' : 'male'}`)} · {t('nid.maskedSummary', { last4: d.nationalIdMasked.slice(-4) })}
          </p>
        )}
        <p className="mt-1 text-sm">{t('doctor.patients.canSee', { sections: sectionList(lookup.accessibleSections) })}</p>
        {lookup.emergencyAccessUntil && <p className="mt-1 text-sm font-medium text-critical-700">{t('doctor.record.emergencyTitle', { time: formatTime(lookup.emergencyAccessUntil) })}</p>}
      </div>
      <ButtonLink icon={FolderOpen} to={`/doctor/patients/${lookup.patientId}`} aria-label={t('doctor.patients.openRecordOf', { name: name ?? t('doctor.patients.nameHidden') })}>
        {t('doctor.patients.openRecord')}
      </ButtonLink>
    </div>
  );
}
