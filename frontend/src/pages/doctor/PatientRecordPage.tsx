import { ArrowLeft, ClipboardPlus, Pill, Siren, Stethoscope } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import { usePatientRecord } from '../../record/usePatientRecord';
import type { PatientRecordQuery as PatientRecordResult, RecordCategory } from '../../gql/graphql';
import { formatDate, formatTime } from '../../lib/format';
import { inOrder } from '../../patient/sections';
import { MedicineLines, PrescriptionCode, RX_TONE } from '../../record/prescriptions';
import { Allergies, Conditions, CriticalFacts, Diagnoses, Files, Labs, Visits } from '../../record/RecordSections';
import { Timeline } from '../../record/Timeline';
import { AccessSummary } from '../../ui/AccessSummary';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button, ButtonLink } from '../../ui/Button';
import { IdentityBand } from '../../ui/IdentityBand';
import { DataTable, type Column } from '../../ui/Table';
import { Tabs } from '../../ui/Tabs';
import { BreakGlassDialog } from './BreakGlassDialog';
import type { Issued } from './PrescribePage';
import { CancelPrescriptionDialog, DiagnosisDialog, DiagnosisStatusDialog, VisitDialog } from '../../record/RecordDialogs';

type Rec = PatientRecordResult['patientRecord'];
type Rx = NonNullable<Rec['prescriptions']>[number];
type Dx = NonNullable<Rec['diagnoses']>[number];

/** The record tabs a doctor can ever see, in reading order (personal details are in the band). */
const TABS: RecordCategory[] = ['encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'];
/** The parts the history (first tab) is made of. */
const HISTORY: RecordCategory[] = ['encounters', 'diagnoses', 'prescriptions', 'labs', 'documents'];
/** One patient's record as this doctor may see it now, with the doctor's actions. */
export function PatientRecordPage() {
  const { patientId = '' } = useParams();
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [notice, setNotice] = useState<string>();
  // A prescription just issued on the prescribe page; read once, then dropped from history.
  const [issued] = useState<Issued | undefined>(() => (location.state as { issued?: Issued } | null)?.issued);
  useEffect(() => {
    if (issued) navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const { access, record, sections, has } = usePatientRecord(patientId);

  const [tab, setTab] = useState<string>();
  const [dialog, setDialog] = useState<'visit' | 'diagnosis' | 'emergency' | null>(null);
  const [statusOf, setStatusOf] = useState<Dx | null>(null);
  const [cancelOf, setCancelOf] = useState<{ id: string; medicines: string } | null>(null);

  if (access.loading && !access.data) return <PageLoading />;
  if (access.error && !access.data) return <PageError error={access.error} onRetry={() => void access.refetch()} />;

  const back = (
    <Link to="/doctor" className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-id-800 underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
      {t('doctor.record.back')}
    </Link>
  );

  // Access ended (consent stopped, emergency access over): say so, and offer emergency access.
  if (sections.length === 0) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        {back}
        <PageHeader title={t('doctor.record.title')} />
        <Alert
          tone="warning"
          title={t('doctor.record.noAccessTitle')}
          action={
            <Button size="sm" variant="danger" icon={Siren} onClick={() => setDialog('emergency')}>
              {t('doctor.emergency.title')}
            </Button>
          }
        >
          {t('doctor.record.noAccessBody')}
        </Alert>
        <BreakGlassDialog target={dialog === 'emergency' ? { patientId, name: null } : null} onClose={() => setDialog(null)} />
      </div>
    );
  }

  if (record.loading && !record.data) return <PageLoading />;
  if (record.error && !record.data) return <PageError error={record.error} onRetry={() => void record.refetch()} />;
  const rec = record.data!.patientRecord;
  const d = rec.demographics ?? null;
  const name = d ? `${d.firstName} ${d.lastName}` : null;
  const emergencyUntil = access.data!.patientRecord.emergencyAccessUntil;
  const consentUntil = access.data!.patientsSharedWithMe.find((p) => p.patientId === patientId)?.expiresAt ?? null;
  const notShared = inOrder(TABS.filter((s) => !has(s))).map((s) => t(`sections.${s}`));
  const hasHistory = HISTORY.some(has);
  const current = tab && (tab === 'history' ? hasHistory : TABS.includes(tab as RecordCategory)) ? tab : hasHistory ? 'history' : (TABS.find(has) ?? 'encounters');
  const saved = (message: string) => setNotice(message);
  const list = (items: string[]) => new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(items);

  const hasActions = has('prescriptions') || has('encounters') || has('diagnoses');
  const actions = hasActions ? (
    <div className="flex flex-wrap items-center gap-3">
      {has('prescriptions') && (
        <ButtonLink icon={Pill} to={`/doctor/patients/${patientId}/prescribe`}>
          {t('doctor.record.prescribe')}
        </ButtonLink>
      )}
      {has('encounters') && (
        <Button variant="secondary" icon={Stethoscope} onClick={() => setDialog('visit')}>
          {t('doctor.record.recordVisit')}
        </Button>
      )}
      {has('diagnoses') && (
        <Button variant="secondary" icon={ClipboardPlus} onClick={() => setDialog('diagnosis')}>
          {t('doctor.record.addDiagnosis')}
        </Button>
      )}
    </div>
  ) : null;

  const panel = (section: RecordCategory, content: ReactNode) =>
    has(section) ? (
      content
    ) : (
      <div className="py-6">
        <p className="font-medium">{t('tabs.notSharedTitle', { section: t(`sections.${section}`) })}</p>
        <p className="mt-1 text-ink-muted">{t('tabs.notSharedBody', { patient: name ?? t('doctor.record.nameHidden') })}</p>
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      {back}
      {emergencyUntil && (
        <Alert tone="critical" title={t('doctor.record.emergencyTitle', { time: formatTime(emergencyUntil) })}>
          {t('doctor.record.emergencyBody')}
        </Alert>
      )}
      {issued && (
        <Alert tone="success" title={t('doctor.record.issuedTitle', { code: issued.code })} announce>
          <p>{t('doctor.record.issuedBody')}</p>
          {issued.warnings.length > 0 && (
            <>
              <p className="mt-2 font-medium">{t('doctor.record.issuedWarnings')}</p>
              <ul className="ms-5 list-disc">
                {issued.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </>
          )}
        </Alert>
      )}
      {notice && <Alert tone="success" title={notice} announce />}

      {d ? (
        <>
          <PageHeader title={`${name} · ${t('doctor.record.title')}`} titleHidden />
          <IdentityBand
            firstName={d.firstName}
            lastName={d.lastName}
            dateOfBirth={d.dateOfBirth}
            gender={d.gender}
            bloodType={d.bloodType}
            residence={d.governorate}
            nationalId={d.nationalIdMasked}
            headingLevel="h2"
            access={emergencyUntil ? undefined : <AccessSummary patientName={d.firstName} until={consentUntil} notShared={notShared} />}
            criticalFacts={
              [...(rec.allergies ?? []), ...(rec.chronicConditions ?? [])].some((x) => x.isActive) ? <CriticalFacts allergies={rec.allergies ?? []} conditions={rec.chronicConditions ?? []} /> : undefined
            }
          />
          {actions}
        </>
      ) : (
        <PageHeader title={t('doctor.record.title')} description={t('doctor.record.nameHidden')} actions={actions} />
      )}

      <div className="rounded-lg border border-line bg-surface p-5">
        <Tabs
          label={t('doctor.record.tabsLabel')}
          value={current}
          onChange={setTab}
          items={[
            ...(hasHistory
              ? [
                  {
                    id: 'history',
                    label: t('timeline.tab'),
                    panel: (
                      <Timeline
                        encounters={rec.encounters}
                        diagnoses={rec.diagnoses}
                        prescriptions={rec.prescriptions}
                        labReports={rec.labReports}
                        documents={rec.documents}
                        notShared={HISTORY.filter((s) => !has(s)).map((s) => t(`sections.${s}`))}
                      />
                    ),
                  },
                ]
              : []),
            { id: 'encounters', label: t('sections.encounters'), locked: !has('encounters'), panel: panel('encounters', <Visits rows={rec.encounters ?? []} />) },
            {
              id: 'diagnoses',
              label: t('sections.diagnoses'),
              locked: !has('diagnoses'),
              panel: panel(
                'diagnoses',
                <Diagnoses
                  rows={rec.diagnoses ?? []}
                  actions={(dx) =>
                    dx.mine ? (
                      <Button size="sm" variant="secondary" onClick={() => setStatusOf(dx)} aria-label={t('doctor.record.changeStatusOf', { diagnosis: dx.description })}>
                        {t('doctor.record.changeStatus')}
                      </Button>
                    ) : null
                  }
                />,
              ),
            },
            {
              id: 'prescriptions',
              label: t('sections.prescriptions'),
              locked: !has('prescriptions'),
              panel: panel('prescriptions', <Prescriptions rows={rec.prescriptions ?? []} onCancel={(rx) => setCancelOf({ id: rx.id, medicines: list(rx.items.map((i) => i.genericName)) })} />),
            },
            { id: 'labs', label: t('sections.labs'), locked: !has('labs'), panel: panel('labs', <Labs rows={rec.labReports ?? []} />) },
            { id: 'allergies', label: t('sections.allergies'), locked: !has('allergies'), panel: panel('allergies', <Allergies rows={rec.allergies ?? []} />) },
            { id: 'chronic_conditions', label: t('sections.chronic_conditions'), locked: !has('chronic_conditions'), panel: panel('chronic_conditions', <Conditions rows={rec.chronicConditions ?? []} />) },
            { id: 'documents', label: t('sections.documents'), locked: !has('documents'), panel: panel('documents', <Files rows={rec.documents ?? []} />) },
          ]}
        />
      </div>

      <VisitDialog open={dialog === 'visit'} onClose={() => setDialog(null)} onSaved={saved} patientId={patientId} />
      <DiagnosisDialog open={dialog === 'diagnosis'} onClose={() => setDialog(null)} onSaved={saved} patientId={patientId} visits={rec.encounters ?? []} />
      <DiagnosisStatusDialog diagnosis={statusOf} onClose={() => setStatusOf(null)} onSaved={saved} />
      <CancelPrescriptionDialog prescription={cancelOf} onClose={() => setCancelOf(null)} onSaved={saved} />
    </div>
  );
}

/** Medicines on a prescription, one per line, with how to take them. */
function Prescriptions({ rows, onCancel }: { rows: Rx[]; onCancel: (rx: Rx) => void }) {
  const { t, i18n } = useTranslation();
  const list = (items: string[]) => new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(items);
  const columns: Column<Rx>[] = [
    { key: 'issued', header: t('doctor.record.issued'), cell: (r) => formatDate(r.issuedAt), sortValue: (r) => r.issuedAt, nowrap: true },
    { key: 'medicines', header: t('doctor.record.medicines'), cell: (r) => <MedicineLines items={r.items} /> },
    { key: 'prescriber', header: t('doctor.record.prescriber'), cell: (r) => (r.mine ? t('doctor.record.yours') : r.doctorName) },
    { key: 'code', header: t('doctor.record.code'), cell: (r) => <PrescriptionCode code={r.publicCode} /> },
    {
      key: 'status',
      header: t('record.columns.status'),
      cell: (r) => (
        <>
          <Badge tone={RX_TONE[r.status]}>{t(`rx.status.${r.status}` as 'rx.status.issued')}</Badge>
          {r.cancelReason && <p className="mt-1 text-sm text-ink-muted">{r.cancelReason}</p>}
        </>
      ),
    },
    {
      key: 'actions',
      header: t('record.columns.actions'),
      cell: (r) =>
        r.mine && r.status === 'issued' ? (
          <Button size="sm" variant="secondary" onClick={() => onCancel(r)} aria-label={t('doctor.record.cancelRxOf', { medicines: list(r.items.map((i) => i.genericName)) })}>
            {t('doctor.record.cancelRx')}
          </Button>
        ) : null,
    },
  ];
  return <DataTable caption={t('sections.prescriptions')} captionHidden columns={columns} rows={rows} rowKey={(r) => r.id} emptyMessage={t('doctor.record.noPrescriptions')} initialSort={{ key: 'issued', direction: 'descending' }} stackTitle="medicines" />;
}
