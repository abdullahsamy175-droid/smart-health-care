import { ClipboardList, FileText, FlaskConical, PackageCheck, Pill, Stethoscope, type LucideIcon } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../lib/format';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { CheckboxField, SelectField, TextField } from '../ui/Field';
import { MedicineLines, RX_TONE } from './prescriptions';
import { DownloadButton } from './RecordSections';
import { buildTimeline, byMonth, filterTimeline, KINDS, placesIn, type Kind, type TimelineEvent, type TimelineParts } from './timelineEvents';

const ICON: Record<Kind, LucideIcon> = { visit: Stethoscope, diagnosis: ClipboardList, prescription: Pill, dispensing: PackageCheck, lab: FlaskConical, file: FileText };
const DX_TONE: Record<string, BadgeTone> = { provisional: 'warning', confirmed: 'id', resolved: 'success', ruled_out: 'neutral' };
const LAB_TONE: Record<string, BadgeTone> = { ordered: 'info', in_progress: 'info', completed: 'success', cancelled: 'neutral' };
const PAGE = 40;

export interface TimelineProps extends TimelineParts {
  /** Parts the reader may not see, by name ("Lab results"), so an incomplete history says so. */
  notShared?: string[];
}

/**
 * The record as one history, newest first, across every hospital, doctor and pharmacy (FR2.1).
 * Filter by kind of event, by place and by words; long histories show 40 events at a time.
 */
export function Timeline({ notShared = [], ...parts }: TimelineProps) {
  const { t, i18n } = useTranslation();
  const events = useMemo(() => buildTimeline(parts), [parts.encounters, parts.diagnoses, parts.prescriptions, parts.labReports, parts.documents]); // eslint-disable-line react-hooks/exhaustive-deps
  const places = useMemo(() => placesIn(events), [events]);
  const [kinds, setKinds] = useState<ReadonlySet<Kind>>(() => new Set(KINDS));
  const [place, setPlace] = useState('');
  const [words, setWords] = useState('');
  const [shown, setShown] = useState(PAGE);

  const present = KINDS.filter((k) => events.some((e) => e.kind === k));
  const matching = filterTimeline(events, { kinds, place, words });
  const filtered = kinds.size < KINDS.length || place !== '' || words.trim() !== '';
  const visible = matching.slice(0, shown);
  const monthName = (key: string) => new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' }).format(new Date(`${key}-15T12:00:00`));

  const reset = () => {
    setKinds(new Set(KINDS));
    setPlace('');
    setWords('');
    setShown(PAGE);
  };
  const toggle = (k: Kind) => {
    const next = new Set(kinds);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setKinds(next);
    setShown(PAGE);
  };

  const missing = notShared.length > 0 && (
    <p className="text-sm text-ink-muted">{t('timeline.notShared', { parts: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(notShared) })}</p>
  );

  if (events.length === 0) {
    return (
      <div className="flex flex-col gap-2 py-6">
        <p className="text-ink-muted">{t('timeline.empty')}</p>
        {missing}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 border-b border-line pb-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            type="search"
            label={t('timeline.search')}
            hint={t('timeline.searchHint')}
            required={false}
            value={words}
            onChange={(e) => {
              setWords(e.target.value);
              setShown(PAGE);
            }}
          />
          {places.length > 1 && (
            <SelectField
              label={t('timeline.where')}
              required={false}
              value={place}
              onChange={(e) => {
                setPlace(e.target.value);
                setShown(PAGE);
              }}
            >
              <option value="">{t('timeline.everywhere')}</option>
              {places.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        {present.length > 1 && (
          <fieldset>
            <legend className="mb-2 text-[0.9375rem] font-medium text-ink">{t('timeline.show')}</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {present.map((k) => (
                <CheckboxField
                  key={k}
                  label={t('timeline.kindCount', { kind: t(`timeline.kinds.${k}`), count: events.filter((e) => e.kind === k).length })}
                  checked={kinds.has(k)}
                  onChange={() => toggle(k)}
                />
              ))}
            </div>
          </fieldset>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p role="status" className="text-sm text-ink-muted">
            {filtered ? t('timeline.showingFiltered', { shown: matching.length, count: events.length }) : t('timeline.showingAll', { count: events.length })}
          </p>
          {filtered && (
            <Button size="sm" variant="secondary" onClick={reset}>
              {t('timeline.clear')}
            </Button>
          )}
        </div>
        {missing}
      </div>

      {matching.length === 0 ? (
        <p className="py-2 text-ink-muted">{t('timeline.noMatch')}</p>
      ) : (
        byMonth(visible).map((group) => (
          <section key={group.month} aria-labelledby={`tl-${group.month}`}>
            <h3 id={`tl-${group.month}`} className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted">
              {monthName(group.month)}
            </h3>
            <ol className="flex flex-col border-s-2 border-line">
              {group.events.map((e) => (
                <Event key={e.id} event={e} />
              ))}
            </ol>
          </section>
        ))
      )}

      {matching.length > shown && (
        <Button variant="secondary" className="self-start" onClick={() => setShown(shown + PAGE)}>
          {t('timeline.showOlder', { count: Math.min(PAGE, matching.length - shown) })}
        </Button>
      )}
    </div>
  );
}

function Event({ event: e }: { event: TimelineEvent }) {
  const { t, i18n } = useTranslation();
  const Icon = ICON[e.kind];
  const list = (items: string[]) => new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(items);
  // A collection names its pharmacy in the title already.
  const who = e.kind === 'dispensing' ? '' : [e.person, e.place].filter(Boolean).join(' · ');

  let title: ReactNode;
  let status: ReactNode = null;
  let body: ReactNode = null;
  switch (e.kind) {
    case 'visit':
      title = t('timeline.visit', { type: t(`record.encounterType.${e.visit.type}` as 'record.encounterType.outpatient') });
      body = (
        <>
          {e.visit.chiefComplaint && <p>{e.visit.chiefComplaint}</p>}
          {e.visit.notes && <p className="text-sm text-ink-muted">{e.visit.notes}</p>}
        </>
      );
      break;
    case 'diagnosis':
      title = (
        <>
          {e.diagnosis.description}
          {e.diagnosis.icd10Code && (
            <>
              {' '}
              <span className="tabular text-sm font-normal text-ink-muted">{e.diagnosis.icd10Code}</span>
            </>
          )}
        </>
      );
      status = <Badge tone={DX_TONE[e.diagnosis.status]}>{t(`record.diagnosisStatus.${e.diagnosis.status}` as 'record.diagnosisStatus.confirmed')}</Badge>;
      body = e.diagnosis.notes && <p className="text-sm text-ink-muted">{e.diagnosis.notes}</p>;
      break;
    case 'prescription':
      title = t('timeline.prescribed', { medicines: list(e.prescription.items.map((i) => i.genericName)) });
      status = <Badge tone={RX_TONE[e.prescription.status]}>{t(`rx.status.${e.prescription.status}` as 'rx.status.issued')}</Badge>;
      body = (
        <>
          <MedicineLines items={e.prescription.items} />
          {e.prescription.cancelReason && <p className="text-sm text-ink-muted">{t('rx.cancelled', { reason: e.prescription.cancelReason })}</p>}
        </>
      );
      break;
    case 'dispensing':
      title = t('timeline.dispensed', { pharmacy: e.handover.pharmacyName });
      body = (
        <>
          <ul className="flex flex-col gap-0.5">
            {e.handover.items.map((i) => (
              <li key={i.prescriptionItemId}>
                <span className="font-medium">{i.genericName}</span>
                {i.strength && <span className="text-ink-muted"> {i.strength}</span>}
                <span className="text-ink-muted"> · {t('rx.quantity', { count: i.quantity })}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-ink-muted">{t('timeline.fromPrescription', { doctor: e.prescription.doctorName, date: formatDate(e.prescription.issuedAt) })}</p>
        </>
      );
      break;
    case 'lab': {
      const lab = e.lab;
      if (e.stage === 'ordered') {
        title = t('timeline.labOrdered', { test: lab.testName });
        // Once results are in, the result event carries the status; the order is just history.
        if (!lab.resultedAt) status = <Badge tone={LAB_TONE[lab.status]}>{t(`record.labStatus.${lab.status}` as 'record.labStatus.ordered')}</Badge>;
      } else {
        title = t('timeline.labResults', { test: lab.testName });
        const flagged = lab.results.filter((r) => r.flag && r.flag !== 'normal');
        status = flagged.length > 0 ? <Badge tone={flagged.some((r) => r.flag?.startsWith('critical')) ? 'critical' : 'warning'}>{t('timeline.outOfRange', { count: flagged.length })}</Badge> : null;
        body = (
          <>
            {lab.summary && <p>{lab.summary}</p>}
            {flagged.length > 0 && (
              <ul className="flex flex-col gap-0.5 text-sm">
                {flagged.map((r) => (
                  <li key={r.id}>
                    <span className="font-medium">{r.analyte}</span>{' '}
                    <bdi className="tabular">
                      {r.value}
                      {r.unit ? ` ${r.unit}` : ''}
                    </bdi>{' '}
                    <span className="text-ink-muted">({t(`record.labFlag.${r.flag}` as 'record.labFlag.low')})</span>
                  </li>
                ))}
              </ul>
            )}
            {lab.fileId && <DownloadButton url={`/api/files/${lab.fileId}`} name={`${lab.testName}.pdf`} />}
          </>
        );
      }
      break;
    }
    case 'file':
      title = t('timeline.fileAdded', { name: e.file.originalName });
      body = <DownloadButton url={e.file.downloadUrl} name={e.file.originalName} />;
      break;
  }

  return (
    <li className="relative pb-5 ps-8 last:pb-1">
      <span aria-hidden className="absolute -start-[0.8125rem] top-0 flex size-6 items-center justify-center rounded-full border border-line bg-surface text-id-800">
        <Icon className="size-3.5" />
      </span>
      <p className="text-sm text-ink-muted">
        <time dateTime={e.at}>{formatDate(e.at)}</time> · {t(`timeline.kind.${e.kind}`)}
      </p>
      <div className="mt-0.5 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h4 className="font-semibold break-words">{title}</h4>
        {status}
      </div>
      {who && <p className="text-sm text-ink-muted">{who}</p>}
      {body && <div className="mt-2 flex flex-col items-start gap-2">{body}</div>}
    </li>
  );
}
