import { useQuery } from '@apollo/client/react';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import type { MyRecordQuery as MyRecordResult } from '../../gql/graphql';
import { formatDate } from '../../lib/format';
import { MyRecordQuery } from '../../patient/documents';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { Button } from '../../ui/Button';

type Rx = NonNullable<MyRecordResult['myRecord']['prescriptions']>[number];
const STATUS_TONE: Record<string, BadgeTone> = { issued: 'id', partially_dispensed: 'warning', dispensed: 'success', cancelled: 'neutral', expired: 'neutral' };
const isCurrent = (rx: Rx) => rx.status === 'issued' || rx.status === 'partially_dispensed';

/** The patient's prescriptions: codes to show at a pharmacy first, then the history. */
export function PrescriptionsPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(MyRecordQuery);
  const all = [...(data?.myRecord.prescriptions ?? [])].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const current = all.filter(isCurrent);
  const past = all.filter((rx) => !isCurrent(rx));

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={t('rx.title')} description={t('rx.intro')} />
      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <section aria-labelledby="rx-current" className="flex flex-col gap-3">
            <h2 id="rx-current" className="text-lg font-semibold">
              {t('rx.current')}
            </h2>
            {current.length === 0 ? <p className="text-ink-muted">{t('rx.noneCurrent')}</p> : current.map((rx) => <PrescriptionCard key={rx.id} rx={rx} />)}
          </section>
          <section aria-labelledby="rx-past" className="flex flex-col gap-3">
            <h2 id="rx-past" className="text-lg font-semibold">
              {t('rx.past')}
            </h2>
            {past.length === 0 ? <p className="text-ink-muted">{t('rx.nonePast')}</p> : past.map((rx) => <PrescriptionCard key={rx.id} rx={rx} />)}
          </section>
        </>
      )}
    </div>
  );
}

function PrescriptionCard({ rx }: { rx: Rx }) {
  const { t } = useTranslation();
  const current = isCurrent(rx);
  const headingId = `rx-${rx.id}`;
  return (
    <article aria-labelledby={headingId} className={current ? 'rounded-lg border border-id-200 bg-surface p-5' : 'rounded-lg border border-line bg-surface p-5'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id={headingId} className="font-semibold">
            {rx.items.map((i) => i.genericName).join(', ')}
          </h3>
          <p className="text-sm text-ink-muted">
            {t('rx.byDoctor', { doctor: rx.doctorName })} · {t('rx.issued', { date: formatDate(rx.issuedAt) })}
          </p>
        </div>
        <Badge tone={STATUS_TONE[rx.status]}>{t(`rx.status.${rx.status}` as 'rx.status.issued')}</Badge>
      </div>

      {current && <CodeBlock code={rx.publicCode} expiresAt={rx.expiresAt} />}
      {rx.status === 'cancelled' && rx.cancelReason && <p className="mt-3 text-sm">{t('rx.cancelled', { reason: rx.cancelReason })}</p>}

      <h4 className="sr-only">{t('rx.medicinesHeading')}</h4>
      <ul className="mt-4 flex flex-col divide-y divide-line border-t border-line">
        {rx.items.map((item) => (
          <li key={item.id} className="py-3">
            <p className="font-medium">
              {item.genericName}
              {item.strength && <span className="font-normal text-ink-muted"> {item.strength}</span>}
              <span className="font-normal text-ink-muted"> · {item.form}</span>
            </p>
            <p className="mt-0.5">
              {[item.dosage, item.frequency, item.route, item.durationDays ? t('rx.forDays', { count: item.durationDays }) : null].filter(Boolean).join(', ')}
            </p>
            {item.instructions && <p className="mt-0.5 text-sm text-ink-muted">{item.instructions}</p>}
            <p className="mt-0.5 text-sm text-ink-muted">
              {rx.status === 'issued' ? t('rx.quantity', { count: item.quantity }) : t('rx.collected', { done: item.dispensedQuantity, total: item.quantity })}
            </p>
          </li>
        ))}
      </ul>
      {rx.notes && <p className="mt-2 text-sm text-ink-muted">{rx.notes}</p>}
    </article>
  );
}

/** The pharmacy code, large and easy to read out or copy. */
function CodeBlock({ code, expiresAt }: { code: string; expiresAt: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-id-200 bg-id-50 px-4 py-3">
      <div>
        <p className="text-sm text-ink-muted">{t('rx.code')}</p>
        <p dir="ltr" className="tabular text-start text-2xl font-semibold tracking-[0.08em] text-id-900">
          {code}
        </p>
        <p className="text-sm text-ink-muted">{t('rx.expires', { date: formatDate(expiresAt) })}</p>
      </div>
      <Button
        size="sm"
        variant="secondary"
        icon={copied ? Check : Copy}
        aria-label={t('rx.copyCode', { code })}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            // No clipboard permission: the code is on screen to read out or type.
          }
        }}
      >
        <span aria-live="polite">{copied ? t('common.copied') : t('common.copy')}</span>
      </Button>
    </div>
  );
}
