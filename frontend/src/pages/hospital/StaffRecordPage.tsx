import { ArrowLeft, FilePlus2, FlaskConical, PencilLine, Stethoscope } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import type { RecordCategory } from '../../gql/graphql';
import { useArrivalNotice } from '../../app/useArrivalNotice';
import { useMyHospital } from '../../hospital/useMyHospital';
import { inOrder } from '../../patient/sections';
import { VisitDialog } from '../../record/RecordDialogs';
import { Files, Labs, Visits } from '../../record/RecordSections';
import { Timeline } from '../../record/Timeline';
import { usePatientRecord } from '../../record/usePatientRecord';
import { AccessSummary } from '../../ui/AccessSummary';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { IdentityBand } from '../../ui/IdentityBand';
import { Tabs } from '../../ui/Tabs';
import { PatientDetailsDialog, UploadDocumentDialog } from './StaffDialogs';

/** What hospital staff can ever see of a record (backend READ_CAP), besides personal details in the band. */
const TABS: RecordCategory[] = ['encounters', 'labs', 'documents'];

/** One patient's record as the hospital may see it now, with the desk's and the lab's actions. */
export function StaffRecordPage() {
  const { patientId = '' } = useParams();
  const { t } = useTranslation();
  const hospital = useMyHospital();
  const [notice, setNotice] = useArrivalNotice();
  const { access, record, sections, has } = usePatientRecord(patientId);
  const [tab, setTab] = useState<string>();
  const [dialog, setDialog] = useState<'visit' | 'upload' | 'details' | null>(null);

  const back = (
    <Link to="/hospital/patients" className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-id-800 underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
      {t('hospital.record.back')}
    </Link>
  );

  if (access.loading && !access.data) return <PageLoading />;
  if (access.error && !access.data) return <PageError error={access.error} onRetry={() => void access.refetch()} />;
  if (sections.length === 0) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        {back}
        <PageHeader title={t('hospital.record.title')} />
        <Alert tone="warning" title={t('hospital.record.noAccessTitle')}>
          {t('hospital.record.noAccessBody', { hospital: hospital.name })}
        </Alert>
      </div>
    );
  }
  if (record.loading && !record.data) return <PageLoading />;
  if (record.error && !record.data) return <PageError error={record.error} onRetry={() => void record.refetch()} />;

  const rec = record.data!.patientRecord;
  const d = rec.demographics ?? null;
  const name = d ? `${d.firstName} ${d.lastName}` : null;
  const consentUntil = access.data!.patientsSharedWithMe.find((p) => p.patientId === patientId)?.expiresAt ?? null;
  const notShared = inOrder(TABS.filter((s) => !has(s))).map((s) => t(`sections.${s}`));
  // The history is made of the same parts as the tabs here (visits, lab results, files).
  const hasHistory = TABS.some(has);
  const current = tab && (tab === 'history' ? hasHistory : TABS.includes(tab as RecordCategory)) ? tab : hasHistory ? 'history' : 'encounters';
  const saved = (message: string) => setNotice(message);
  const resultsPath = `/hospital/patients/${patientId}/results`;

  const actions = (
    <div className="flex flex-wrap items-center gap-3">
      {has('labs') && (
        <ButtonLink icon={FlaskConical} to={resultsPath}>
          {t('hospital.record.addResults')}
        </ButtonLink>
      )}
      {has('encounters') && (
        <Button variant="secondary" icon={Stethoscope} onClick={() => setDialog('visit')}>
          {t('hospital.record.recordVisit')}
        </Button>
      )}
      {has('documents') && (
        <Button variant="secondary" icon={FilePlus2} onClick={() => setDialog('upload')}>
          {t('hospital.record.upload')}
        </Button>
      )}
      {d && (
        <Button variant="secondary" icon={PencilLine} onClick={() => setDialog('details')}>
          {t('hospital.record.editDetails')}
        </Button>
      )}
    </div>
  );

  const panel = (section: RecordCategory, content: ReactNode) =>
    has(section) ? (
      content
    ) : (
      <div className="py-6">
        <p className="font-medium">{t('tabs.notSharedTitle', { section: t(`sections.${section}`) })}</p>
        <p className="mt-1 text-ink-muted">{t('tabs.notSharedBody', { patient: name ?? t('hospital.nameHidden') })}</p>
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      {back}
      {notice && <Alert tone="success" title={notice} announce />}
      {d ? (
        <>
          <PageHeader title={`${name} · ${t('hospital.record.title')}`} titleHidden />
          <IdentityBand
            firstName={d.firstName}
            lastName={d.lastName}
            dateOfBirth={d.dateOfBirth}
            gender={d.gender}
            bloodType={d.bloodType}
            residence={d.governorate}
            nationalId={d.nationalIdMasked}
            headingLevel="h2"
            access={<AccessSummary patientName={d.firstName} until={consentUntil} notShared={notShared} />}
          />
          <Contact demographics={d} />
          {actions}
        </>
      ) : (
        <PageHeader title={t('hospital.record.title')} description={t('hospital.nameHidden')} actions={actions} />
      )}

      <div className="rounded-lg border border-line bg-surface p-5">
        <Tabs
          label={t('hospital.record.tabsLabel')}
          value={current}
          onChange={setTab}
          items={[
            ...(hasHistory
              ? [{ id: 'history', label: t('timeline.tab'), panel: <Timeline encounters={rec.encounters} labReports={rec.labReports} documents={rec.documents} notShared={notShared} /> }]
              : []),
            { id: 'encounters', label: t('sections.encounters'), locked: !has('encounters'), panel: panel('encounters', <Visits rows={rec.encounters ?? []} />) },
            {
              id: 'labs',
              label: t('sections.labs'),
              locked: !has('labs'),
              panel: panel(
                'labs',
                <Labs
                  rows={rec.labReports ?? []}
                  action={(r) =>
                    r.status === 'ordered' || r.status === 'in_progress' ? (
                      <ButtonLink size="sm" variant="secondary" to={`${resultsPath}?order=${r.id}`} aria-label={t('hospital.lab.enterResultsFor', { test: r.testName })}>
                        {t('hospital.lab.enterResults')}
                      </ButtonLink>
                    ) : null
                  }
                />,
              ),
            },
            { id: 'documents', label: t('sections.documents'), locked: !has('documents'), panel: panel('documents', <Files rows={rec.documents ?? []} />) },
          ]}
        />
      </div>

      <VisitDialog staff open={dialog === 'visit'} onClose={() => setDialog(null)} onSaved={saved} patientId={patientId} />
      <UploadDocumentDialog open={dialog === 'upload'} onClose={() => setDialog(null)} onSaved={saved} patientId={patientId} />
      {d && <PatientDetailsDialog open={dialog === 'details'} onClose={() => setDialog(null)} onSaved={saved} patient={d} />}
    </div>
  );
}

/** Phone and emergency contact: what the desk checks with the patient at each visit. */
function Contact({ demographics: d }: { demographics: { phone?: string | null; address?: string | null; emergencyContact?: { name?: string | null; phone?: string | null; relation?: string | null } | null } }) {
  const { t } = useTranslation();
  const c = d.emergencyContact;
  const contact = c?.name ? [c.name, c.relation && `(${c.relation})`].filter(Boolean).join(' ') : null;
  return (
    <dl className="grid gap-x-8 gap-y-3 rounded-lg border border-line bg-surface px-5 py-4 sm:grid-cols-3">
      <div>
        <dt className="text-sm text-ink-muted">{t('hospital.register.phone')}</dt>
        <dd className="tabular font-medium">{d.phone ? <bdi dir="ltr">{d.phone}</bdi> : <span className="font-normal text-ink-muted">{t('hospital.record.notGiven')}</span>}</dd>
      </div>
      <div>
        <dt className="text-sm text-ink-muted">{t('hospital.register.address')}</dt>
        <dd className="font-medium">{d.address ?? <span className="font-normal text-ink-muted">{t('hospital.record.notGiven')}</span>}</dd>
      </div>
      <div>
        <dt className="text-sm text-ink-muted">{t('hospital.register.contactHeading')}</dt>
        <dd className="font-medium">
          {contact ?? <span className="font-normal text-ink-muted">{t('hospital.record.notGiven')}</span>}
          {c?.phone && (
            <>
              {' · '}
              <bdi dir="ltr" className="tabular">
                {c.phone}
              </bdi>
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}
