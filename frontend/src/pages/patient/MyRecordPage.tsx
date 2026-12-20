import { useQuery } from '@apollo/client/react';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import { MyRecordQuery } from '../../patient/documents';
import { Allergies, Conditions, CriticalFacts, Diagnoses, Fact, Files, Labs, Visits } from '../../record/RecordSections';
import { Timeline } from '../../record/Timeline';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { IdentityBand } from '../../ui/IdentityBand';
import { Tabs } from '../../ui/Tabs';
import { ContactDialog } from './ContactDialog';
import { PatientGlance } from './PatientGlance';

/** A patient's own record: who they are, what to know first, then each part in a tab. */
export function MyRecordPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(MyRecordQuery);
  const [tab, setTab] = useState('history');
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  if (loading && !data) return <PageLoading />;
  if (error && !data) return <PageError error={error} onRetry={() => void refetch()} />;
  const record = data!.myRecord;
  const d = record.demographics;

  const hasCriticalFacts = [...(record.allergies ?? []), ...(record.chronicConditions ?? [])].some((x) => x.isActive);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('record.title')} titleHidden={Boolean(d)} />
      {d && (
        <IdentityBand
          firstName={d.firstName}
          lastName={d.lastName}
          dateOfBirth={d.dateOfBirth}
          gender={d.gender}
          bloodType={d.bloodType}
          residence={d.governorate}
          nationalId={d.nationalIdMasked}
          headingLevel="h2"
          criticalFacts={hasCriticalFacts ? <CriticalFacts allergies={record.allergies ?? []} conditions={record.chronicConditions ?? []} /> : undefined}
        />
      )}

      <PatientGlance prescriptions={record.prescriptions} />

      {saved && <Alert tone="success" title={t('record.contactSaved')} announce />}

      {d && (
        <section aria-labelledby="contact-heading" className="rounded-lg border border-line bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 id="contact-heading" className="text-lg font-semibold">
              {t('record.contact')}
            </h2>
            <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditing(true)} aria-label={t('record.editContact')}>
              {t('common.edit')}
            </Button>
          </div>
          <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label={t('record.phone')} value={d.phone && <bdi dir="ltr">{d.phone}</bdi>} />
            <Fact label={t('record.address')} value={d.address} />
            <Fact label={t('record.governorate')} value={d.governorate} />
            <Fact
              label={t('record.emergencyContact')}
              value={
                d.emergencyContact ? (
                  <>
                    {d.emergencyContact.name}
                    {d.emergencyContact.relation && <span className="text-ink-muted"> ({d.emergencyContact.relation})</span>}
                    {d.emergencyContact.phone && (
                      <>
                        <br />
                        <bdi dir="ltr">{d.emergencyContact.phone}</bdi>
                      </>
                    )}
                  </>
                ) : (
                  <span className="text-ink-muted">{t('record.emergencyNone')}</span>
                )
              }
            />
          </dl>
          <ContactDialog
            open={editing}
            onClose={() => setEditing(false)}
            demographics={d}
            onSaved={() => {
              setSaved(true);
              void refetch();
            }}
          />
        </section>
      )}

      <div className="rounded-lg border border-line bg-surface p-5">
        <Tabs
          label={t('record.tabsLabel')}
          value={tab}
          onChange={setTab}
          items={[
            {
              id: 'history',
              label: t('timeline.tab'),
              panel: <Timeline encounters={record.encounters} diagnoses={record.diagnoses} prescriptions={record.prescriptions} labReports={record.labReports} documents={record.documents} />,
            },
            { id: 'encounters', label: t('sections.encounters'), panel: <Visits rows={record.encounters ?? []} /> },
            { id: 'diagnoses', label: t('sections.diagnoses'), panel: <Diagnoses rows={record.diagnoses ?? []} /> },
            { id: 'labs', label: t('sections.labs'), panel: <Labs rows={record.labReports ?? []} /> },
            { id: 'allergies', label: t('sections.allergies'), panel: <Allergies rows={record.allergies ?? []} /> },
            { id: 'chronic_conditions', label: t('sections.chronic_conditions'), panel: <Conditions rows={record.chronicConditions ?? []} /> },
            { id: 'documents', label: t('sections.documents'), panel: <Files rows={record.documents ?? []} /> },
          ]}
        />
        <p className="mt-6 border-t border-line pt-4 text-sm text-ink-muted">
          <Trans i18nKey="record.whereToFind" components={{ to: <Link to="/patient/prescriptions" className="font-medium text-id-800 underline" /> }} />
        </p>
      </div>
    </div>
  );
}
