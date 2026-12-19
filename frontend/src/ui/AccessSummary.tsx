import { Lock, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx';

export interface AccessSummaryProps {
  /** Who shared the record: the patient. */
  patientName: string;
  /** When the sharing ends (ISO date); null or absent means until the patient stops it. */
  until?: string | null;
  /** Sections of the record the patient has not shared with this viewer. */
  notShared?: string[];
  className?: string;
}

/** What a staff member has been allowed to see, and for how long: the consent behind the screen. */
export function AccessSummary({ patientName, until, notShared = [], className }: AccessSummaryProps) {
  const { t, i18n } = useTranslation();
  const date = until ? new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(until)) : undefined;
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(notShared);

  return (
    <div className={cx('flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.875rem] text-ink-muted', className)}>
      <span className="inline-flex items-center gap-1.5">
        <ShieldCheck aria-hidden className="size-4 shrink-0 text-id-700" />
        {date ? t('access.sharedUntil', { patient: patientName, date }) : t('access.sharedOpen', { patient: patientName })}
      </span>
      {notShared.length > 0 && (
        <span className="inline-flex items-center gap-1.5">
          <Lock aria-hidden className="size-3.5 shrink-0" />
          {t('access.notShared', { sections: list })}
        </span>
      )}
    </div>
  );
}
