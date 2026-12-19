import { CircleCheck, Info, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx';

export type Tone = 'critical' | 'warning' | 'success' | 'info';

// Each tone has its own icon shape and a spoken tone word, so meaning never rests on colour.
export const toneStyles: Record<Tone, { box: string; icon: LucideIcon; iconColour: string }> = {
  critical: { box: 'bg-critical-50 border-critical-200 text-critical-900', icon: OctagonAlert, iconColour: 'text-critical-700' },
  warning: { box: 'bg-warning-50 border-warning-200 text-warning-900', icon: TriangleAlert, iconColour: 'text-warning-700' },
  success: { box: 'bg-success-50 border-success-200 text-success-900', icon: CircleCheck, iconColour: 'text-success-900' },
  info: { box: 'bg-info-50 border-info-200 text-info-900', icon: Info, iconColour: 'text-info-900' },
};

export interface AlertProps {
  tone: Tone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /**
   * Announce to screen readers when it appears (results of an action). Leave off for alerts that
   * are part of the page on arrival, such as a patient's allergies.
   */
  announce?: boolean;
  className?: string;
}

export function Alert({ tone, title, children, action, announce = false, className }: AlertProps) {
  const { t } = useTranslation();
  const { box, icon: Icon, iconColour } = toneStyles[tone];
  const role = announce ? (tone === 'critical' || tone === 'warning' ? 'alert' : 'status') : undefined;
  return (
    <div role={role} className={cx('flex gap-3 rounded-md border p-3.5', box, className)}>
      <Icon aria-hidden className={cx('mt-0.5 size-5 shrink-0', iconColour)} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          <span className="sr-only">{t(`tone.${tone}`)}: </span>
          {title}
        </p>
        {children && <div className="mt-0.5 text-[0.9375rem]">{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}
