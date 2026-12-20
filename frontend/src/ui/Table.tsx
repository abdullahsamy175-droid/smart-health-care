import { ArrowUpDown, ChevronDown, ChevronUp, Inbox } from 'lucide-react';
import { Fragment, useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx';
import { useMediaQuery } from './useMediaQuery';

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Present to make the column sortable. */
  sortValue?: (row: T) => string | number;
  align?: 'start' | 'end';
  /** Use for codes, IDs and dates so digits line up and don't wrap. */
  nowrap?: boolean;
}

export interface DataTableProps<T> {
  caption: string;
  captionHidden?: boolean;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  emptyMessage?: string;
  initialSort?: { key: string; direction: 'ascending' | 'descending' };
  /**
   * On phones (under 640px) each row becomes a stacked item: this column as its title, the others
   * as labelled lines. Defaults to the first column. Pass `false` to keep a sideways-scrolling table.
   */
  stackTitle?: string | false;
}

export function DataTable<T>({ caption, captionHidden, columns, rows, rowKey, loading, emptyMessage, initialSort, stackTitle }: DataTableProps<T>) {
  const { t } = useTranslation();
  const [sort, setSort] = useState(initialSort);
  const wide = useMediaQuery('(min-width: 40rem)');
  const captionId = useId();

  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const factor = sort!.direction === 'ascending' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = col.sortValue!(a);
      const y = col.sortValue!(b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * factor;
    });
  }, [rows, columns, sort]);

  const toggle = (key: string) =>
    setSort((s) => ({ key, direction: s?.key === key && s.direction === 'ascending' ? 'descending' : 'ascending' }));

  const empty = (
    <>
      <Inbox aria-hidden className="mx-auto mb-2 size-6 text-ink-faint" />
      {emptyMessage ?? t('common.noResults')}
    </>
  );

  if (!wide && stackTitle !== false) {
    const title = columns.find((c) => c.key === stackTitle) ?? columns[0]!;
    const rest = columns.filter((c) => c !== title);
    return (
      <div role="region" aria-labelledby={captionId}>
        <p id={captionId} className={cx('pb-3 text-base font-semibold text-ink', captionHidden && 'sr-only')}>
          {caption}
        </p>
        {loading ? (
          <ul aria-busy className="divide-y divide-line border-y border-line">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex flex-col gap-2 py-3">
                <span className="block h-4 w-2/3 animate-pulse rounded-sm bg-id-50" />
                <span className="block h-3.5 w-1/2 animate-pulse rounded-sm bg-id-50" />
              </li>
            ))}
          </ul>
        ) : sorted.length === 0 ? (
          <p className="border-y border-line py-8 text-center text-ink-muted">{empty}</p>
        ) : (
          <ul aria-labelledby={captionId} className="divide-y divide-line border-y border-line">
            {sorted.map((row) => (
              <li key={rowKey(row)} className="py-3">
                <div className="font-semibold text-ink">{title.cell(row)}</div>
                <dl className="mt-1.5 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-[0.9375rem]">
                  {rest.map((c) => (
                    <Fragment key={c.key}>
                      <dt className="text-[0.8125rem] leading-6 text-ink-muted">{c.header}</dt>
                      <dd className="min-w-0">{c.cell(row)}</dd>
                    </Fragment>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    // Scrolls sideways on narrow screens; focusable so keyboard users can scroll it too.
    // "relative" keeps visually hidden labels (absolutely positioned) inside the scroll area;
    // without it they escape and widen the whole page on phones.
    <div role="region" aria-label={caption} tabIndex={0} className="relative overflow-x-auto rounded-md">
      <table aria-busy={loading || undefined} className="w-full border-collapse text-[0.9375rem]">
        <caption className={cx('pb-3 text-start text-base font-semibold text-ink', captionHidden && 'sr-only')}>{caption}</caption>
        <thead>
          <tr className="border-b border-line-strong">
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const Icon = !active ? ArrowUpDown : sort!.direction === 'ascending' ? ChevronUp : ChevronDown;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={c.sortValue ? (active ? sort!.direction : 'none') : undefined}
                  className={cx('px-3 py-2 text-[0.8125rem] font-semibold text-ink-muted first:ps-0 last:pe-0', c.align === 'end' ? 'text-end' : 'text-start', c.nowrap && 'whitespace-nowrap')}
                >
                  {c.sortValue ? (
                    <button type="button" onClick={() => toggle(c.key)} className={cx('inline-flex items-center gap-1 rounded-sm hover:text-ink', active && 'text-ink')}>
                      {c.header}
                      <Icon aria-hidden className={cx('size-3.5', !active && 'opacity-50')} />
                      <span className="sr-only">{t('common.sortBy', { column: c.header })}</span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            [0, 1, 2].map((i) => (
              <tr key={i} className="border-b border-line">
                {columns.map((c) => (
                  <td key={c.key} className="px-3 py-3 first:ps-0 last:pe-0">
                    <span className="block h-3.5 w-3/4 animate-pulse rounded-sm bg-id-50" />
                  </td>
                ))}
              </tr>
            ))
          ) : sorted.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-8 text-center text-ink-muted">
                {empty}
              </td>
            </tr>
          ) : (
            sorted.map((row) => (
              <tr key={rowKey(row)} className="border-b border-line transition-colors last:border-0 hover:bg-ground">
                {columns.map((c) => (
                  <td key={c.key} className={cx('px-3 py-2.5 align-top first:ps-0 last:pe-0', c.align === 'end' ? 'text-end' : 'text-start', c.nowrap && 'whitespace-nowrap')}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
