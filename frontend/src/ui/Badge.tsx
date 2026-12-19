import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from './cx';

export type BadgeTone = 'neutral' | 'id' | 'success' | 'warning' | 'critical' | 'info';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-ground text-ink-muted border-line',
  id: 'bg-id-50 text-id-800 border-id-200',
  success: 'bg-success-50 text-success-900 border-success-200',
  warning: 'bg-warning-50 text-warning-900 border-warning-200',
  critical: 'bg-critical-50 text-critical-900 border-critical-200',
  info: 'bg-info-50 text-info-900 border-info-200',
};

/** A short status in words (Issued, Dispensed, Revoked). The words carry the meaning; colour helps. */
export function Badge({ tone = 'neutral', icon: Icon, children }: { tone?: BadgeTone; icon?: LucideIcon; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.8125rem] font-medium leading-5', tones[tone])}>
      {Icon && <Icon aria-hidden className="size-3.5" />}
      {children}
    </span>
  );
}
