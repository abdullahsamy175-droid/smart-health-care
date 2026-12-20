import { useMutation, useQuery } from '@apollo/client/react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { readError } from '../lib/errors';
import { fromLocalInputs, toLocalInputs } from '../lib/format';
import { DirectoryQuery } from '../patient/documents';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { SelectField, TextAreaField, TextField } from '../ui/Field';
import { MyAppointmentsQuery, RequestAppointmentMutation } from './documents';

interface Doctor {
  id: string;
  fullName: string;
  specialty: string;
  hospitals: { id: string; name: string }[];
}

const OWN_CLINIC = 'own';

/** The patient's request: a doctor, where, when, and why. */
export function RequestAppointmentDialog({ open, onClose, onSent }: { open: boolean; onClose: () => void; onSent: (message: string) => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [place, setPlace] = useState(OWN_CLINIC);
  const tomorrow = toLocalInputs(new Date(Date.now() + 86_400_000)).date;
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ doctor?: string; when?: string; reason?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [request, { loading }] = useMutation(RequestAppointmentMutation, { refetchQueries: [{ query: MyAppointmentsQuery }], awaitRefetchQueries: true });

  useEffect(() => {
    if (!open) return;
    setDoctor(null);
    setPlace(OWN_CLINIC);
    setDate('');
    setTime('10:00');
    setReason('');
    setErrors({});
    setFailure(null);
  }, [open]);

  const pick = (d: Doctor) => {
    setDoctor(d);
    setPlace(d.hospitals[0]?.id ?? OWN_CLINIC);
    setErrors((e) => ({ ...e, doctor: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const start = fromLocalInputs(date, time);
    const next = {
      doctor: doctor ? undefined : t('appointments.form.pickDoctor'),
      when: start ? undefined : t('appointments.form.pickTime'),
      reason: reason.trim() ? undefined : t('appointments.form.reasonMissing'),
    };
    setErrors(next);
    if (next.doctor || next.when || next.reason) {
      const form = document.getElementById(formId);
      form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    try {
      await request({ variables: { input: { doctorId: doctor!.id, hospitalId: place === OWN_CLINIC ? null : place, start: start!.toISOString(), reason: reason.trim() } } });
      onSent(t('appointments.form.sent', { doctor: doctor!.fullName }));
      onClose();
    } catch (e) {
      const info = readError(e);
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('appointments.form.title')}
      description={t('appointments.form.description')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={loading}>
            {t('appointments.form.send')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        {failure && <Alert tone="critical" title={failure} announce />}
        {doctor ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-line px-4 py-3">
            <div>
              <p className="text-sm text-ink-muted">{t('appointments.form.doctor')}</p>
              <p className="font-medium">{doctor.fullName}</p>
              <p className="text-sm text-ink-muted">{doctor.specialty}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setDoctor(null)}>
              {t('appointments.form.change')}
            </Button>
          </div>
        ) : (
          <DoctorSearch error={errors.doctor} onPick={pick} />
        )}
        {doctor && (
          <SelectField label={t('appointments.form.place')} value={place} onChange={(e) => setPlace(e.target.value)}>
            {doctor.hospitals.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
            <option value={OWN_CLINIC}>{t('appointments.ownClinicOf', { doctor: doctor.fullName })}</option>
          </SelectField>
        )}
        <fieldset className="flex flex-col gap-1.5">
          <legend className="sr-only">{t('appointments.form.when')}</legend>
          <div className="grid grid-cols-2 gap-3">
            <TextField label={t('appointments.form.date')} type="date" min={tomorrow} value={date} onChange={(e) => setDate(e.target.value)} error={errors.when} />
            <TextField label={t('appointments.form.time')} type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          <p className="text-sm text-ink-muted">{t('appointments.form.timeHint')}</p>
        </fieldset>
        <TextAreaField label={t('appointments.form.reason')} hint={t('appointments.form.reasonHint')} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} error={errors.reason} />
      </form>
    </Dialog>
  );
}

function DoctorSearch({ error, onPick }: { error?: string; onPick: (d: Doctor) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const resultsId = useId();
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const enabled = search.length >= 2;
  const { data, loading, error: searchError } = useQuery(DirectoryQuery, { variables: { search, doctors: true, hospitals: false, pharmacies: false }, skip: !enabled });
  const results = data?.doctors ?? [];
  return (
    <div className="flex flex-col gap-3">
      <TextField
        label={t('appointments.form.search')}
        hint={t('appointments.form.searchHint')}
        type="search"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-controls={resultsId}
        error={error}
      />
      <div id={resultsId} aria-live="polite">
        {enabled && loading && <p className="text-sm text-ink-muted">{t('appointments.form.searching')}</p>}
        {enabled && searchError && <p className="text-sm font-medium text-critical-700">{t('auth.errors.network')}</p>}
        {enabled && !loading && !searchError && results.length === 0 && <p className="text-sm text-ink-muted">{t('appointments.form.noMatches')}</p>}
        {results.length > 0 && (
          <ul aria-label={t('appointments.form.results')} className="flex max-h-56 flex-col divide-y divide-line overflow-y-auto rounded-md border border-line">
            {results.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => onPick(d)} className="flex w-full px-4 py-3 text-start hover:bg-id-50">
                  <span>
                    <span className="block font-medium">{d.fullName}</span>
                    <span className="block text-sm text-ink-muted">{[d.specialty, ...d.hospitals.map((h) => h.name)].join(' · ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
