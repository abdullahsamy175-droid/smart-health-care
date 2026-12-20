import { Download } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  RecordAllergyFieldsFragment as AllergyRow,
  RecordConditionFieldsFragment as ConditionRow,
  RecordDiagnosisFieldsFragment as DiagnosisRow,
  RecordEncounterFieldsFragment as EncounterRow,
  RecordFileFieldsFragment as FileRow,
  RecordLabFieldsFragment as LabRow,
} from '../gql/graphql';
import { downloadFile, formatSize } from '../lib/download';
import { formatDate } from '../lib/format';
import { Alert } from '../ui/Alert';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { DataTable, type Column } from '../ui/Table';

/*
 * The parts of a record as tables and cards, shared by the patient's own view and a doctor's.
 * Each takes rows shaped by the fragments in ./fragments.ts.
 */

export const SEVERITY_TONE: Record<string, BadgeTone> = { mild: 'neutral', moderate: 'warning', severe: 'critical', life_threatening: 'critical' };
const FLAG_TONE: Record<string, BadgeTone> = { normal: 'success', low: 'warning', high: 'warning', abnormal: 'warning', critical_low: 'critical', critical_high: 'critical' };
const DX_TONE: Record<string, BadgeTone> = { provisional: 'warning', confirmed: 'id', resolved: 'success', ruled_out: 'neutral' };

export const allergyName = (a: Pick<AllergyRow, 'medicationName' | 'allergen'>) => a.medicationName ?? a.allergen;

/** What a reader must see first: severe allergies and long-term conditions, then milder allergies. */
export function CriticalFacts({ allergies, conditions }: { allergies: AllergyRow[]; conditions: ConditionRow[] }) {
  const { t } = useTranslation();
  const active = allergies.filter((a) => a.isActive);
  const ongoing = conditions.filter((c) => c.isActive);
  if (active.length + ongoing.length === 0) return null;
  return (
    <>
      {active
        .filter((a) => a.severity === 'severe' || a.severity === 'life_threatening')
        .map((a) => (
          <Alert key={a.id} tone="critical" title={t(a.severity === 'severe' ? 'record.severeAllergy' : 'record.lifeThreateningAllergy', { name: allergyName(a) })}>
            {a.reaction}
          </Alert>
        ))}
      {ongoing.map((c) => (
        <Alert key={c.id} tone="warning" title={t('record.longTerm', { name: c.conditionName })}>
          {[c.icd10Code, c.diagnosedOn && t('record.sinceDate', { date: formatDate(c.diagnosedOn) })].filter(Boolean).join(', ')}
        </Alert>
      ))}
      <div className="flex flex-wrap gap-2">
        {active
          .filter((a) => a.severity === 'mild' || a.severity === 'moderate')
          .map((a) => (
            <Badge key={a.id} tone={SEVERITY_TONE[a.severity]}>
              {t('record.allergyBadge', { severity: t(`record.severity.${a.severity}` as 'record.severity.mild'), name: allergyName(a) })}
            </Badge>
          ))}
      </div>
    </>
  );
}

export function Fact({ label, value }: { label: string; value: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-ink">{value || <span className="text-ink-faint">{t('common.notRecorded')}</span>}</dd>
    </div>
  );
}

export function Visits({ rows }: { rows: EncounterRow[] }) {
  const { t } = useTranslation();
  const columns: Column<EncounterRow>[] = [
    { key: 'date', header: t('record.columns.date'), cell: (r) => formatDate(r.occurredAt), sortValue: (r) => r.occurredAt, nowrap: true },
    { key: 'type', header: t('record.columns.type'), cell: (r) => t(`record.encounterType.${r.type}` as 'record.encounterType.outpatient') },
    {
      key: 'reason',
      header: t('record.columns.reason'),
      cell: (r) => (
        <>
          <span className="font-medium">{r.chiefComplaint ?? '—'}</span>
          {r.notes && <p className="mt-0.5 text-sm text-ink-muted">{r.notes}</p>}
        </>
      ),
    },
    { key: 'doctor', header: t('record.columns.doctor'), cell: (r) => r.doctorName ?? '—' },
    { key: 'hospital', header: t('record.columns.hospital'), cell: (r) => r.hospitalName ?? '—' },
  ];
  return <DataTable caption={t('sections.encounters')} captionHidden columns={columns} rows={rows} rowKey={(r) => r.id} emptyMessage={t('record.empty.encounters')} initialSort={{ key: 'date', direction: 'descending' }} stackTitle="reason" />;
}

/** Diagnoses; `actions` adds a last column (a doctor changing the status of their own). */
export function Diagnoses<R extends DiagnosisRow>({ rows, actions }: { rows: R[]; actions?: (row: R) => ReactNode }) {
  const { t } = useTranslation();
  const columns: Column<R>[] = [
    { key: 'date', header: t('record.columns.date'), cell: (r) => formatDate(r.diagnosedAt), sortValue: (r) => r.diagnosedAt, nowrap: true },
    {
      key: 'diagnosis',
      header: t('record.columns.diagnosis'),
      cell: (r) => (
        <>
          <span className="font-medium">{r.description}</span>
          {r.icd10Code && <span className="tabular ms-2 text-sm text-ink-muted">{r.icd10Code}</span>}
          {r.notes && <p className="mt-0.5 text-sm text-ink-muted">{r.notes}</p>}
        </>
      ),
    },
    { key: 'status', header: t('record.columns.status'), cell: (r) => <Badge tone={DX_TONE[r.status]}>{t(`record.diagnosisStatus.${r.status}` as 'record.diagnosisStatus.confirmed')}</Badge> },
    { key: 'doctor', header: t('record.columns.doctor'), cell: (r) => r.doctorName },
    ...(actions ? [{ key: 'actions', header: t('record.columns.actions'), cell: actions }] : []),
  ];
  return <DataTable caption={t('sections.diagnoses')} captionHidden columns={columns} rows={rows} rowKey={(r) => r.id} emptyMessage={t('record.empty.diagnoses')} initialSort={{ key: 'date', direction: 'descending' }} stackTitle="diagnosis" />;
}

export function Allergies({ rows }: { rows: AllergyRow[] }) {
  const { t } = useTranslation();
  const columns: Column<AllergyRow>[] = [
    { key: 'allergen', header: t('record.columns.allergen'), cell: (r) => <span className="font-medium">{allergyName(r)}</span> },
    {
      key: 'severity',
      header: t('record.columns.severity'),
      cell: (r) => <Badge tone={SEVERITY_TONE[r.severity]}>{t(`record.severity.${r.severity}` as 'record.severity.mild')}</Badge>,
    },
    { key: 'reaction', header: t('record.columns.reaction'), cell: (r) => r.reaction ?? '—' },
    { key: 'recorded', header: t('record.columns.recorded'), cell: (r) => formatDate(r.createdAt), sortValue: (r) => r.createdAt, nowrap: true },
    { key: 'status', header: t('record.columns.status'), cell: (r) => (r.isActive ? t('record.active') : t('record.inactive')) },
  ];
  return <DataTable caption={t('sections.allergies')} captionHidden columns={columns} rows={rows} rowKey={(r) => r.id} emptyMessage={t('record.empty.allergies')} stackTitle="allergen" />;
}

export function Conditions({ rows }: { rows: ConditionRow[] }) {
  const { t } = useTranslation();
  const columns: Column<ConditionRow>[] = [
    {
      key: 'condition',
      header: t('record.columns.condition'),
      cell: (r) => (
        <>
          <span className="font-medium">{r.conditionName}</span>
          {r.icd10Code && <span className="tabular ms-2 text-sm text-ink-muted">{r.icd10Code}</span>}
          {r.notes && <p className="mt-0.5 text-sm text-ink-muted">{r.notes}</p>}
        </>
      ),
    },
    { key: 'since', header: t('record.columns.since'), cell: (r) => (r.diagnosedOn ? formatDate(r.diagnosedOn) : '—'), nowrap: true },
    { key: 'status', header: t('record.columns.status'), cell: (r) => (r.isActive ? t('record.active') : t('record.inactive')) },
  ];
  return <DataTable caption={t('sections.chronic_conditions')} captionHidden columns={columns} rows={rows} rowKey={(r) => r.id} emptyMessage={t('record.empty.chronic_conditions')} stackTitle="condition" />;
}

export function DownloadButton({ url, name }: { url: string; name: string }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        size="sm"
        variant="secondary"
        icon={Download}
        loading={busy}
        aria-label={t('common.downloadNamed', { name })}
        onClick={async () => {
          setBusy(true);
          setFailed(false);
          try {
            await downloadFile(url, name);
          } catch {
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        {t('common.download')}
      </Button>
      {failed && (
        <span role="alert" className="text-sm font-medium text-critical-700">
          {t('common.downloadFailed')}
        </span>
      )}
    </span>
  );
}

export function Files({ rows }: { rows: FileRow[] }) {
  const { t, i18n } = useTranslation();
  const columns: Column<FileRow>[] = [
    { key: 'file', header: t('record.columns.file'), cell: (r) => <span className="font-medium break-all">{r.originalName}</span> },
    { key: 'kind', header: t('record.columns.kind'), cell: (r) => t(`record.fileKind.${r.category === 'labs' ? 'labs' : 'documents'}`) },
    { key: 'size', header: t('record.columns.size'), cell: (r) => formatSize(r.sizeBytes, i18n.language), nowrap: true },
    { key: 'added', header: t('record.columns.added'), cell: (r) => formatDate(r.createdAt), sortValue: (r) => r.createdAt, nowrap: true },
    { key: 'actions', header: t('record.columns.actions'), cell: (r) => <DownloadButton url={r.downloadUrl} name={r.originalName} /> },
  ];
  return <DataTable caption={t('sections.documents')} captionHidden columns={columns} rows={rows} rowKey={(r) => r.id} emptyMessage={t('record.empty.documents')} initialSort={{ key: 'added', direction: 'descending' }} stackTitle="file" />;
}

/** Lab reports as cards: each test's results with their flags, and the report file if there is one. */
export function Labs<R extends LabRow>({ rows, action }: { rows: R[]; action?: (report: R) => ReactNode }) {
  const { t } = useTranslation();
  if (rows.length === 0) return <p className="py-6 text-ink-muted">{t('record.empty.labs')}</p>;
  const sorted = [...rows].sort((a, b) => (b.resultedAt ?? b.orderedAt).localeCompare(a.resultedAt ?? a.orderedAt));
  type Result = LabRow['results'][number];
  const columns: Column<Result>[] = [
    { key: 'test', header: t('record.columns.test'), cell: (r) => <span className="font-medium">{r.analyte}</span> },
    {
      key: 'result',
      header: t('record.columns.result'),
      cell: (r) => (
        <span className="tabular">
          <bdi>
            {r.value}
            {r.unit ? ` ${r.unit}` : ''}
          </bdi>
        </span>
      ),
      nowrap: true,
    },
    { key: 'range', header: t('record.columns.range'), cell: (r) => (r.referenceRange ? <bdi className="tabular">{r.referenceRange}</bdi> : '—'), nowrap: true },
    { key: 'status', header: t('record.columns.status'), cell: (r) => (r.flag ? <Badge tone={FLAG_TONE[r.flag]}>{t(`record.labFlag.${r.flag}` as 'record.labFlag.normal')}</Badge> : '—') },
  ];
  return (
    <ul className="flex flex-col gap-5">
      {sorted.map((report) => (
        <li key={report.id} className="rounded-md border border-line p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">{report.testName}</h3>
              <p className="mt-0.5 text-sm text-ink-muted">
                {[
                  report.resultedAt ? t('record.resultedOn', { date: formatDate(report.resultedAt) }) : t('record.orderedOn', { date: formatDate(report.orderedAt) }),
                  report.hospitalName && t('record.atHospital', { hospital: report.hospitalName }),
                ]
                  .filter(Boolean)
                  .join(' ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone={report.status === 'completed' ? 'success' : report.status === 'cancelled' ? 'neutral' : 'info'}>{t(`record.labStatus.${report.status}` as 'record.labStatus.completed')}</Badge>
              {action?.(report)}
            </div>
          </div>
          {report.summary && <p className="mt-3">{report.summary}</p>}
          <div className="mt-3">
            {report.results.length > 0 ? (
              <DataTable caption={t('record.resultsCaption', { test: report.testName })} captionHidden columns={columns} rows={report.results} rowKey={(r) => r.id} stackTitle="test" />
            ) : (
              <p className="text-sm text-ink-muted">{t('record.noResultsYet')}</p>
            )}
          </div>
          {report.fileId && (
            <div className="mt-3">
              <DownloadButton url={`/api/files/${report.fileId}`} name={`${report.testName}.pdf`} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
