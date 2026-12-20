import { useMutation, useQuery } from '@apollo/client/react';
import { CalendarPlus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import { CancelMyAppointmentMutation, MyAppointmentsQuery } from '../../appointments/documents';
import { isUpcoming, placeOf, StatusBadge, timeChanged, when, type Appointment } from '../../appointments/present';
import { RequestAppointmentDialog } from '../../appointments/RequestAppointmentDialog';
import { readError } from '../../lib/errors';
import { formatAppointment } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';

/** The patient's appointments: ask for one, see replies, cancel. */
export function AppointmentsPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(MyAppointmentsQuery, { fetchPolicy: 'cache-and-network' });
  const [asking, setAsking] = useState(false);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [cancel, cancelState] = useMutation(CancelMyAppointmentMutation, { refetchQueries: [{ query: MyAppointmentsQuery }], awaitRefetchQueries: true });

  const all = data?.myAppointments ?? [];
  const upcoming = all.filter((a) => isUpcoming(a)).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const past = all.filter((a) => !isUpcoming(a));

  const confirmCancel = async () => {
    if (!cancelling) return;
    setFailure(null);
    try {
      await cancel({ variables: { id: cancelling.id } });
      setMessage(t('appointments.cancelled'));
      setCancelling(null);
    } catch (e) {
      const info = readError(e);
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        title={t('appointments.title')}
        description={t('appointments.intro')}
        actions={
          <Button icon={CalendarPlus} onClick={() => setAsking(true)}>
            {t('appointments.ask')}
          </Button>
        }
      />
      {message && <Alert tone="success" title={message} announce />}
      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <section aria-labelledby="upcoming-heading" className="flex flex-col gap-3">
            <h2 id="upcoming-heading" className="text-lg font-semibold text-ink">
              {t('appointments.upcoming')}
            </h2>
            {upcoming.length === 0 ? (
              <p className="rounded-lg border border-line bg-surface p-5 text-ink-muted">{t('appointments.noneUpcoming')}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {upcoming.map((a) => (
                  <li key={a.id}>
                    <AppointmentCard appointment={a} onCancel={() => setCancelling(a)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="past-heading" className="flex flex-col gap-3">
            <h2 id="past-heading" className="text-lg font-semibold text-ink">
              {t('appointments.past')}
            </h2>
            {past.length === 0 ? (
              <p className="rounded-lg border border-line bg-surface p-5 text-ink-muted">{t('appointments.nonePast')}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {past.map((a) => (
                  <li key={a.id}>
                    <AppointmentCard appointment={a} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <RequestAppointmentDialog open={asking} onClose={() => setAsking(false)} onSent={setMessage} />
      <Dialog
        open={!!cancelling}
        onClose={() => {
          setCancelling(null);
          setFailure(null);
        }}
        title={t('appointments.cancelTitle')}
        description={cancelling ? t('appointments.cancelBody', { when: when(cancelling), doctor: cancelling.doctorName }) : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)}>
              {t('appointments.keep')}
            </Button>
            <Button variant="danger" loading={cancelState.loading} onClick={() => void confirmCancel()}>
              {t('appointments.cancel')}
            </Button>
          </>
        }
      >
        {failure && <Alert tone="critical" title={failure} announce />}
      </Dialog>
    </div>
  );
}

function AppointmentCard({ appointment: a, onCancel }: { appointment: Appointment; onCancel?: () => void }) {
  const { t } = useTranslation();
  return (
    <article aria-label={`${when(a)}, ${a.doctorName}`} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="tabular text-lg font-semibold text-ink">{when(a)}</p>
          <StatusBadge appointment={a} t={t} viewer="patient" />
        </div>
        <p className="mt-1 font-medium text-ink">
          {a.doctorName} <span className="font-normal text-ink-muted">· {a.doctorSpecialty}</span>
        </p>
        <p className="text-ink-muted">{placeOf(a, t)}</p>
        {a.reason && <p className="mt-2 text-ink">{t('appointments.reason', { reason: a.reason })}</p>}
        {timeChanged(a) && <p className="mt-1 text-sm text-ink-muted">{t('appointments.youAsked', { when: formatAppointment(a.requestedStart!) })}</p>}
        {a.responseNote && <p className="mt-2 rounded-md bg-info-50 px-3 py-2 text-info-900">{t('appointments.clinicNote', { note: a.responseNote })}</p>}
      </div>
      {onCancel && (
        <Button variant="secondary" size="sm" onClick={onCancel}>
          {t('appointments.cancel')}
        </Button>
      )}
    </article>
  );
}
