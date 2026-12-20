import { useTranslation } from 'react-i18next';
import type { BadgeTone } from '../ui/Badge';

/** A prescription's status colour, the same for doctors, pharmacists and patients. */
export const RX_TONE: Record<string, BadgeTone> = { issued: 'id', partially_dispensed: 'warning', dispensed: 'success', cancelled: 'neutral', expired: 'neutral' };

export interface MedicineLine {
  id: string;
  genericName: string;
  strength?: string | null;
  dosage: string;
  frequency: string;
  route?: string | null;
  durationDays?: number | null;
  quantity: number;
}

/** "1 tablet, every 8 hours, for 5 days · Quantity 20": the doctor's directions for each medicine. */
export function directions(i: MedicineLine, t: (key: 'rx.forDays', options: { count: number }) => string) {
  return [i.dosage, i.frequency, i.route, i.durationDays ? t('rx.forDays', { count: i.durationDays }) : null].filter(Boolean).join(', ');
}

export function MedicineLines({ items }: { items: MedicineLine[] }) {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((i) => (
        <li key={i.id}>
          {/* Spaces sit between the spans, not inside them, so screen readers keep the words apart. */}
          <span className="font-medium">{i.genericName}</span>
          {i.strength && (
            <>
              {' '}
              <span className="text-ink-muted">{i.strength}</span>
            </>
          )}
          <span className="block text-sm text-ink-muted">
            {directions(i, t)} · {t('rx.quantity', { count: i.quantity })}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A prescription code, kept left to right and in even-width digits in any language. */
export function PrescriptionCode({ code, className }: { code: string; className?: string }) {
  return (
    <bdi dir="ltr" className={`tabular whitespace-nowrap ${className ?? ''}`}>
      {code}
    </bdi>
  );
}
