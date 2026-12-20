import { useMutation, useQuery } from '@apollo/client/react';
import { Check, Clock, X } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import { ClinicAppointmentsQuery, ConfirmAppointmentMutation, DeclineAppointmentMutation, RecordAppointmentOutcomeMutation } from '../../appointments/documents';
import { placeOf, StatusBadge, timeChanged, when, type Appointment } from '../../appointments/present';
import { useAuth } from '../../auth/AuthProvider';
import { readError } from '../../lib/errors';
import { formatAppointment, fromLocalInputs, toLocalInputs } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { SelectField, TextAreaField, TextField } from '../../ui/Field';
import { DataTable, type Column } from '../../ui/Table';
import { Tabs } from '../../ui/Tabs';

type Pending = { kind: 'move' | 'decline'; appointment: Appointment };
const DURATIONS = [15, 30, 45, 60];

/** Doctors and hospital desks: reply to requests, keep the bookings, record what happened. */
export function ClinicAppointmentsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const desk = user?.role === 'hospital_staff';
  const [tab, setTab] = useState('upcoming');
  const upcoming = useQuery(ClinicAppointmentsQuery, { variables: { past: false }, fetchPolicy: 'cache-and-network' });
  const past = useQuery(ClinicAppointmentsQuery, { variables: { past: true }, skip: tab !== 'past', fetchPolicy: 'cache-and-network' });
  const refetchQueries = [{ query: ClinicAppointmentsQuery, variables: { past: false } }];
  const [confirm, confirming] = useMutation(ConfirmAppointmentMutation, { refetchQueries, awaitRefetchQueries: true });
  const [outcome, recording] = useMutation(RecordAppointmentOutcomeMutation, { refetchQueries, awaitRefetchQueries: true });
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (id: string, action: () => Promise<unknown>, done: string) => {
    setMessage(null);
    setFailure(null);
    setBusy(id);
    try {
      await action();
      setMessage(done);
    } catch (e) {
      const info = readError(e);
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    } finally {
      setBusy(null);
    }
  };

  const list = upcoming.data?.clinicAppointments ?? [];
  const waiting = list.filter((a) => a.status === 'requested');
  const booked = list.filter((a) => a.status === 'confirmed');
  const recordPath = (a: Appointment) => `/${desk ? 'hospital' : 'doctor'}/patients/${a.patientId}`;

  const card = (a: Appointment) => {
    const started = Date.parse(a.start) <= Date.now();
    return (
      <article aria-label={`${when(a)}, ${a.patientName}`} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="tabular text-lg font-semibold text-ink">{when(a)}</p>
            <StatusBadge appointment={a} t={t} viewer="clinic" />
          </div>
          <p className="mt-1 font-medium text-ink">
            {a.patientName} <span className="font-normal text-ink-muted">· {t('appointments.clinic.age', { count: a.patientAge })}</span>
          </p>
          <p className="text-ink-muted">{[desk && t('appointments.clinic.withDoctor', { doctor: a.doctorName }), placeOf(a, t)].filter(Boolean).join(' · ')}</p>
          {a.reason && <p className="mt-2 text-ink">{t('appointments.reason', { reason: a.reason })}</p>}
          {timeChanged(a) && <p className="mt-1 text-sm text-ink-muted">{t('appointments.asked', { when: formatAppointment(a.requestedStart!) })}</p>}
          {a.responseNote && <p className="mt-1 text-sm text-ink-muted">{a.responseNote}</p>}
        </div>
        <div className="flex flex-wrap gap-2 md:justify-end">
          {a.status === 'requested' ? (
            <>
              <Button
                size="sm"
                icon={Check}
                loading={busy === a.id && confirming.loading}
                onClick={() => void act(a.id, () => confirm({ variables: { id: a.id } }), t('appointments.clinic.confirmed', { when: when(a), patient: a.patientName }))}
              >
                {t('appointments.clinic.confirm')}
              </Button>
              <Button size="sm" variant="secondary" icon={Clock} onClick={() => setPending({ kind: 'move', appointment: a })}>
                {t('appointments.clinic.suggest')}
              </Button>
              <Button size="sm" variant="ghost" icon={X} onClick={() => setPending({ kind: 'decline', appointment: a })}>
                {t('appointments.clinic.decline')}
              </Button>
            </>
          ) : started ? (
            <>
              <Button size="sm" loading={busy === a.id && recording.loading} onClick={() => void act(a.id, () => outcome({ variables: { id: a.id, outcome: 'completed' } }), t('appointments.clinic.markedDone'))}>
                {t('appointments.clinic.done')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void act(a.id, () => outcome({ variables: { id: a.id, outcome: 'no_show' } }), t('appointments.clinic.markedMissed'))}>
                {t('appointments.clinic.missed')}
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="secondary" onClick={() => setPending({ kind: 'move', appointment: a })}>
                {t('appointments.clinic.move')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPending({ kind: 'decline', appointment: a })}>
                {t('appointments.clinic.cancelBooking')}
              </Button>
            </>
          )}
          <ButtonLink size="sm" variant="ghost" to={recordPath(a)}>
            {t('appointments.clinic.openRecord')}
          </ButtonLink>
        </div>
      </article>
    );
  };

  const section = (id: string, title: string, items: Appointment[], empty: string) => (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold text-ink">
        {title} <span className="tabular font-normal text-ink-muted">({items.length})</span>
      </h2>
      {items.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-5 text-ink-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((a) => (
            <li key={a.id}>{card(a)}</li>
          ))}
        </ul>
      )}
    </section>
  );

  const columns: Column<Appointment>[] = [
    { key: 'when', header: t('appointments.clinic.columns.when'), cell: (a) => when(a), nowrap: true },
    { key: 'patient', header: t('appointments.clinic.columns.patient'), cell: (a) => <span className="font-medium">{a.patientName}</span> },
    ...(desk ? [{ key: 'doctor', header: t('appointments.clinic.columns.doctor'), cell: (a: Appointment) => a.doctorName }] : []),
    { key: 'place', header: t('appointments.clinic.columns.place'), cell: (a) => placeOf(a, t) },
    { key: 'status', header: t('appointments.clinic.columns.status'), cell: (a) => <StatusBadge appointment={a} t={t} viewer="clinic" /> },
  ];

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader title={t('appointments.title')} description={t(desk ? 'appointments.clinic.introDesk' : 'appointments.clinic.intro')} />
      {message && <Alert tone="success" title={message} announce />}
      {failure && <Alert tone="critical" title={failure} announce />}
      <Tabs
        label={t('appointments.clinic.tabs')}
        value={tab}
        onChange={setTab}
        items={[
          {
            id: 'upcoming',
            label: t('appointments.clinic.upcomingTab'),
            panel:
              upcoming.loading && !upcoming.data ? (
                <PageLoading />
              ) : upcoming.error && !upcoming.data ? (
                <PageError error={upcoming.error} onRetry={() => void upcoming.refetch()} />
              ) : (
                <div className="flex flex-col gap-6">
                  {section('waiting-heading', t('appointments.clinic.waiting'), waiting, t('appointments.clinic.noneWaiting'))}
                  {section('booked-heading', t('appointments.clinic.booked'), booked, t('appointments.clinic.noneBooked'))}
                </div>
              ),
          },
          {
            id: 'past',
            label: t('appointments.clinic.pastTab'),
            panel:
              past.loading && !past.data ? (
                <PageLoading />
              ) : past.error && !past.data ? (
                <PageError error={past.error} onRetry={() => void past.refetch()} />
              ) : (
                <div className="rounded-lg border border-line bg-surface p-5">
                  <DataTable caption={t('appointments.clinic.caption')} captionHidden columns={columns} rows={past.data?.clinicAppointments ?? []} rowKey={(a) => a.id} emptyMessage={t('appointments.clinic.noneHistory')} stackTitle="patient" />
                </div>
              ),
          },
        ]}
      />
      <ReplyDialog pending={pending} onClose={() => setPending(null)} onDone={setMessage} />
    </div>
  );
}

/** Another time (with a note for the patient), or declining / cancelling (with a note). */
function ReplyDialog({ pending, onClose, onDone }: { pending: Pending | null; onClose: () => void; onDone: (message: string) => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const refetchQueries = [{ query: ClinicAppointmentsQuery, variables: { past: false } }];
  const [confirm, confirming] = useMutation(ConfirmAppointmentMutation, { refetchQueries, awaitRefetchQueries: true });
  const [decline, declining] = useMutation(DeclineAppointmentMutation, { refetchQueries, awaitRefetchQueries: true });
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ when?: string; note?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const a = pending?.appointment;
  const moving = pending?.kind === 'move';

  useEffect(() => {
    if (!a) return;
    const start = toLocalInputs(a.start);
    setDate(start.date);
    setTime(start.time);
    setMinutes(Math.round((Date.parse(a.end) - Date.parse(a.start)) / 60_000) || 30);
    setNote('');
    setErrors({});
    setFailure(null);
  }, [a]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!a) return;
    setFailure(null);
    const start = moving ? fromLocalInputs(date, time) : null;
    const next = { when: moving && !start ? t('appointments.form.pickTime') : undefined, note: note.trim() ? undefined : t('appointments.clinic.noteMissing') };
    setErrors(next);
    if (next.when || next.note) {
      document.getElementById(formId)?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    try {
      if (moving) {
        await confirm({ variables: { id: a.id, input: { start: start!.toISOString(), durationMinutes: minutes, note: note.trim() } } });
        onDone(t('appointments.clinic.moved', { when: formatAppointment(start!), patient: a.patientName }));
      } else {
        await decline({ variables: { id: a.id, note: note.trim() } });
        onDone(t('appointments.clinic.declined', { patient: a.patientName }));
      }
      onClose();
    } catch (e) {
      const info = readError(e);
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  const title = !a ? '' : moving ? t('appointments.clinic.moveTitle', { patient: a.patientName }) : t(a.status === 'requested' ? 'appointments.clinic.declineTitle' : 'appointments.clinic.cancelTitle', { patient: a.patientName });
  return (
    <Dialog
      open={!!pending}
      onClose={onClose}
      title={title}
      description={moving ? t('appointments.clinic.moveDescription') : a ? `${when(a)} · ${a.doctorName}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} variant={moving ? 'primary' : 'danger'} loading={confirming.loading || declining.loading}>
            {moving ? t('appointments.clinic.confirm') : a?.status === 'requested' ? t('appointments.clinic.decline') : t('appointments.clinic.cancelBooking')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        {failure && <Alert tone="critical" title={failure} announce />}
        {moving && (
          <div className="grid grid-cols-2 gap-3">
            <TextField label={t('appointments.form.date')} type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.when} />
            <TextField label={t('appointments.form.time')} type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
            <SelectField label={t('appointments.clinic.duration')} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  {t('appointments.clinic.minutes', { count: m })}
                </option>
              ))}
            </SelectField>
          </div>
        )}
        <TextAreaField
          label={t('appointments.clinic.note')}
          hint={moving ? t('appointments.clinic.noteHint') : t('appointments.clinic.declineNoteHint')}
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
          error={errors.note}
        />
      </form>
    </Dialog>
  );
}
