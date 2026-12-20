import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cx } from '../ui/cx';

export interface GlanceItem {
  key: string;
  icon: LucideIcon;
  /** What it counts or shows, e.g. "Waiting for your reply". */
  label: string;
  /** The number or short answer, e.g. "3" or "Tue, Dec 22, 11:30 AM". */
  value: ReactNode;
  /** A line under the value, e.g. the patient's name. */
  detail?: ReactNode;
  /** A page (`/doctor/appointments`) or a place on this page (`#shared-heading`). */
  to: string;
  /** Something is waiting on the reader: the icon turns amber. */
  attention?: boolean;
}

/**
 * The few things a home page should answer before anything else ("anything waiting for me?"),
 * each a link to where it is dealt with. Shown while loading as quiet placeholders, so the page
 * doesn't jump; left out entirely if the data couldn't load, since the pages themselves still work.
 */
export function AtAGlance({ label, items, loading }: { label: string; items: GlanceItem[]; loading?: boolean }) {
  return (
    <section aria-label={label}>
      <ul className="grid gap-3 sm:grid-cols-3">
        {items.map((item) => {
          const Icon = item.icon;
          const body = (
            <>
              <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-md', item.attention ? 'bg-warning-50 text-warning-900' : 'bg-id-50 text-id-800')}>
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm text-ink-muted">{item.label}</span>
                {loading ? (
                  <span aria-hidden className="mt-1 block h-6 w-16 animate-pulse rounded-sm bg-id-50" />
                ) : (
                  // A count reads at a glance; a date or a word stays at body size so it doesn't wrap.
                  <span className={cx('font-semibold text-ink tabular', typeof item.value === 'number' ? 'text-2xl leading-8' : 'text-base leading-6')}>{item.value}</span>
                )}
                {!loading && item.detail && <span className="text-sm text-ink-muted">{item.detail}</span>}
              </span>
            </>
          );
          const className =
            'flex h-full items-start gap-3 rounded-lg border border-line bg-surface p-4 transition-colors hover:border-id-200 hover:bg-id-50/60 active:bg-id-50';
          return (
            <li key={item.key}>
              {item.to.startsWith('#') ? (
                <a href={item.to} className={className}>
                  {body}
                </a>
              ) : (
                <Link to={item.to} className={className}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
