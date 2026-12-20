import { FolderOpen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SharedWithMeQuery } from '../gql/graphql';
import { formatDate } from '../lib/format';
import { SECTIONS } from '../patient/sections';
import { Badge } from '../ui/Badge';
import { Button, ButtonLink } from '../ui/Button';
import { TextField } from '../ui/Field';
import { DataTable, type Column } from '../ui/Table';
import { useSectionList } from './useSectionList';

export type SharedPatient = SharedWithMeQuery['patientsSharedWithMe'][number];

/** Rows shown at first, and added by each "Show more". */
export const PAGE_SIZE = 20;

export interface SharedPatientsListProps {
  headingId: string;
  heading: string;
  rows: SharedPatient[];
  loading: boolean;
  /** Where each "Open record" goes. */
  recordPath: (patientId: string) => string;
  /** The accessible name of "Open record" for one patient ("Open record of Sara Ali"). */
  openLabelOf: (name: string) => string;
  nameHidden: string;
  emptyMessage: string;
  /** What to try when no name matches, e.g. searching by National ID. */
  noMatchHint: string;
}

/**
 * Patients who share their record with the reader, for lists that run to dozens: a count, a filter
 * by name, "Whole record" instead of all eight parts, and 20 rows at a time.
 */
export function SharedPatientsList({ headingId, heading, rows, loading, recordPath, openLabelOf, nameHidden, emptyMessage, noMatchHint }: SharedPatientsListProps) {
  const { t } = useTranslation();
  const sectionList = useSectionList();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE_SIZE);

  const sorted = useMemo(() => [...rows].sort((a, b) => (a.displayName ?? '\uffff').localeCompare(b.displayName ?? '\uffff')), [rows]);
  const q = query.trim().toLocaleLowerCase();
  const matching = q ? sorted.filter((r) => r.displayName?.toLocaleLowerCase().includes(q)) : sorted;
  const visible = matching.slice(0, shown);
  const left = matching.length - visible.length;

  const columns: Column<SharedPatient>[] = [
    {
      key: 'patient',
      header: t('sharedList.columns.patient'),
      cell: (r) => (r.displayName ? <span className="font-medium">{r.displayName}</span> : <span className="text-ink-muted">{nameHidden}</span>),
    },
    {
      key: 'sections',
      header: t('sharedList.columns.sections'),
      cell: (r) => (SECTIONS.every((s) => r.sections.includes(s)) ? <Badge tone="id">{t('sharedList.wholeRecord')}</Badge> : sectionList(r.sections)),
    },
    { key: 'until', header: t('sharedList.columns.until'), cell: (r) => (r.expiresAt ? formatDate(r.expiresAt) : t('sharedList.noEnd')), nowrap: true },
    {
      key: 'record',
      header: t('sharedList.columns.record'),
      cell: (r) => (
        <ButtonLink size="sm" variant="secondary" icon={FolderOpen} to={recordPath(r.patientId)} aria-label={openLabelOf(r.displayName ?? nameHidden)}>
          {t('sharedList.openRecord')}
        </ButtonLink>
      ),
    },
  ];

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2 id={headingId} className="flex items-center gap-2 text-lg font-semibold">
          {heading}
          {!loading && rows.length > 0 && (
            <span className="rounded-full bg-id-50 px-2 py-0.5 text-sm font-medium text-id-800 tabular">
              <span className="sr-only">: </span>
              {rows.length}
            </span>
          )}
        </h2>
        {rows.length > PAGE_SIZE && (
          <TextField
            type="search"
            label={t('sharedList.filter')}
            required={false}
            autoComplete="off"
            className="w-full sm:w-72"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE_SIZE);
            }}
          />
        )}
      </div>

      {q && matching.length === 0 ? (
        <p role="status" className="rounded-lg border border-line bg-surface px-5 py-8 text-center text-ink-muted">
          {t('sharedList.noMatch', { query: query.trim() })} {noMatchHint}
        </p>
      ) : (
        <DataTable caption={heading} captionHidden columns={columns} rows={visible} rowKey={(r) => r.patientId} loading={loading} emptyMessage={emptyMessage} stackTitle="patient" />
      )}

      {matching.length > 0 && (rows.length > PAGE_SIZE || q) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p role="status" className="text-sm text-ink-muted">
            {t('sharedList.showing', { shown: visible.length, total: matching.length })}
          </p>
          {left > 0 && (
            <Button variant="secondary" size="sm" onClick={() => setShown((n) => n + PAGE_SIZE)}>
              {t('sharedList.showMore', { count: Math.min(left, PAGE_SIZE) })}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
