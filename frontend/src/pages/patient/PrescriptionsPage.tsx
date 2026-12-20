import { useMutation, useQuery } from '@apollo/client/react';
import { BellRing, Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import type { MyRecordQuery as MyRecordResult, ReminderFieldsFragment } from '../../gql/graphql';
import { readError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { MyRecordQuery } from '../../patient/documents';
import { MyRemindersQuery, StopReminderMutation } from '../../patient/reminders';
import { Alert } from '../../ui/Alert';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ReminderDialog, type ReminderTarget } from './ReminderDialog';

type Rx = NonNullable<MyRecordResult['myRecord']['prescriptions']>[number];
const STATUS_TONE: Record<string, BadgeTone> = { issued: 'id', partially_dispensed: 'warning', dispensed: 'success', cancelled: 'neutral', expired: 'neutral' };
const isCurrent = (rx: Rx) => rx.status === 'issued' || rx.status === 'partially_dispensed';
/** Reminders can be set while a prescription is valid, collected or not (not once cancelled). */
const canRemind = (rx: Rx) => ['issued', 'partially_dispensed', 'dispensed'].includes(rx.status) && Date.parse(rx.expiresAt) > Date.now();

interface ReminderActions {
  byItem: Map<string, ReminderFieldsFragment>;
  onSet: (target: ReminderTarget) => void;
  onStop: (reminder: ReminderFieldsFragment) => void;
  stopping: string | null;
}

/** The patient's prescriptions: codes to show at a pharmacy first, then the history. */
export function PrescriptionsPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(MyRecordQuery);
  const reminders = useQuery(MyRemindersQuery, { fetchPolicy: 'cache-and-network' });
  const [stopReminder] = useMutation(StopReminderMutation, { refetchQueries: [{ query: MyRemindersQuery }], awaitRefetchQueries: true });
  const [target, setTarget] = useState<ReminderTarget | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'critical'; text: string } | null>(null);
  const byItem = new Map((reminders.data?.myReminders ?? []).map((r) => [r.prescriptionItemId, r]));
  const onStop = async (r: ReminderFieldsFragment) => {
    setMessage(null);
    setStopping(r.id);
    try {
      await stopReminder({ variables: { id: r.id } });
      setMessage({ tone: 'success', text: t('reminders.stopped', { medicine: r.medicine }) });
    } catch (e) {
      const info = readError(e);
      setMessage({ tone: 'critical', text: info.code === 'NETWORK' ? t('auth.errors.network') : info.message });
    } finally {
      setStopping(null);
    }
  };
  const actions: ReminderActions = { byItem, onSet: setTarget, onStop: (r) => void onStop(r), stopping };
  const all = [...(data?.myRecord.prescriptions ?? [])].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const current = all.filter(isCurrent);
  const past = all.filter((rx) => !isCurrent(rx));

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={t('rx.title')} description={t('rx.intro')} />
      {message && <Alert tone={message.tone} title={message.text} announce />}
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
            {current.length === 0 ? <p className="text-ink-muted">{t('rx.noneCurrent')}</p> : current.map((rx) => <PrescriptionCard key={rx.id} rx={rx} reminders={actions} />)}
          </section>
          <section aria-labelledby="rx-past" className="flex flex-col gap-3">
            <h2 id="rx-past" className="text-lg font-semibold">
              {t('rx.past')}
            </h2>
            {past.length === 0 ? <p className="text-ink-muted">{t('rx.nonePast')}</p> : past.map((rx) => <PrescriptionCard key={rx.id} rx={rx} reminders={actions} />)}
          </section>
        </>
      )}
      <ReminderDialog target={target} onClose={() => setTarget(null)} onSaved={(text) => setMessage({ tone: 'success', text })} />
    </div>
  );
}

function PrescriptionCard({ rx, reminders }: { rx: Rx; reminders: ReminderActions }) {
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
            <ReminderRow rx={rx} item={item} actions={reminders} />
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

/** A medicine's reminder: the times set (change, stop), or a button to set them. */
function ReminderRow({ rx, item, actions }: { rx: Rx; item: Rx['items'][number]; actions: ReminderActions }) {
  const { t } = useTranslation();
  const reminder = actions.byItem.get(item.id);
  const target: ReminderTarget = { itemId: item.id, medicine: item.genericName, dosage: item.dosage, frequency: item.frequency, times: reminder?.times };
  if (reminder)
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-id-50 px-3 py-2">
        <BellRing aria-hidden className="size-4 text-id-700" />
        <p className="text-[0.9375rem] text-ink">
          {t('reminders.on', { times: reminder.times.join(', ') })}
          {reminder.endsOn && <span className="text-ink-muted"> · {t('reminders.until', { date: formatDate(reminder.endsOn) })}</span>}
        </p>
        <span className="flex gap-1 ms-auto">
          <Button size="sm" variant="ghost" aria-label={t('reminders.changeAbout', { medicine: item.genericName })} onClick={() => actions.onSet(target)}>
            {t('reminders.change')}
          </Button>
          <Button size="sm" variant="ghost" loading={actions.stopping === reminder.id} aria-label={t('reminders.stopAbout', { medicine: item.genericName })} onClick={() => actions.onStop(reminder)}>
            {t('reminders.stop')}
          </Button>
        </span>
      </div>
    );
  if (!canRemind(rx)) return null;
  return (
    <Button size="sm" variant="secondary" icon={BellRing} className="mt-2" aria-label={t('reminders.remindAbout', { medicine: item.genericName })} onClick={() => actions.onSet(target)}>
      {t('reminders.remind')}
    </Button>
  );
}
