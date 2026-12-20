import { useMutation, useQuery } from '@apollo/client/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AddDiagnosisMutation, CancelPrescriptionMutation, CreateEncounterMutation, HospitalDoctorsQuery, MyHospitalsQuery, UpdateDiagnosisStatusMutation } from './documents';
import type { DiagnosisStatus, EncounterType, RecordDiagnosisFieldsFragment, RecordEncounterFieldsFragment } from '../gql/graphql';
import { readError } from '../lib/errors';
import { formatDate } from '../lib/format';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { SelectField, TextAreaField, TextField } from '../ui/Field';

/*
 * The small writes made from a patient's record (by doctors; a visit also by hospital staff). Each dialog validates what it can,
 * shows the server's message for the rest, and refreshes the record when it saves.
 */

const ENCOUNTER_TYPES: EncounterType[] = ['outpatient', 'follow_up', 'inpatient', 'emergency', 'telemedicine'];
const DIAGNOSIS_STATUSES: DiagnosisStatus[] = ['provisional', 'confirmed', 'resolved', 'ruled_out'];
const ICD10 = /^[A-Z]\d{2}(\.[0-9A-Z]{1,4})?$/;
const refetch = { refetchQueries: ['PatientRecord'], awaitRefetchQueries: true };

/** "2026-12-20T14:05" in local time, for a datetime-local input. */
const localInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

interface Common {
  open: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Turns a failed save into a field error (when the server names the field) or a message. */
function useSaveError() {
  const { t } = useTranslation();
  const [failure, setFailure] = useState<string>();
  const handle = (err: unknown, fields: Record<string, (message: string) => void>) => {
    const info = readError(err);
    const field = info.field && fields[info.field];
    if (field) field(info.message);
    else setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
  };
  return { failure, setFailure, handle };
}

function SaveFailure({ message }: { message?: string }) {
  const { t } = useTranslation();
  return message ? (
    <Alert tone="critical" title={t('common.saveFailed')} announce>
      {message}
    </Alert>
  ) : null;
}

function Footer({ form, label, loading, onClose }: { form: string; label: string; loading: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Button variant="secondary" onClick={onClose}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" form={form} loading={loading}>
        {label}
      </Button>
    </>
  );
}

// ── Visit ─────────────────────────────────────────────────────────────────

/** `staff`: recorded at the desk, at the staff member's hospital, naming the attending doctor. */
export function VisitDialog({ open, onClose, onSaved, patientId, staff = false }: Common & { patientId: string; staff?: boolean }) {
  const { t } = useTranslation();
  // Doctors choose where the visit happened; hospital staff record it at their own hospital and name the attending doctor.
  const hospitals = useQuery(MyHospitalsQuery, { skip: !open });
  const staffHospital = staff ? hospitals.data?.myHospitals[0]?.id : undefined;
  const doctors = useQuery(HospitalDoctorsQuery, { variables: { hospitalId: staffHospital ?? '' }, skip: !open || !staffHospital });
  const [type, setType] = useState<EncounterType>('outpatient');
  const [when, setWhen] = useState('');
  const [where, setWhere] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [whenError, setWhenError] = useState<string>();
  const whenRef = useRef<HTMLInputElement>(null);
  const { failure, setFailure, handle } = useSaveError();
  const [create, { loading }] = useMutation(CreateEncounterMutation, refetch);

  useEffect(() => {
    if (!open) return;
    setType('outpatient');
    setWhen(localInput(new Date()));
    setReason('');
    setNotes('');
    setDoctorId('');
    setWhenError(undefined);
    setFailure(undefined);
  }, [open, setFailure]);
  // Default to the doctor's (first) hospital once the list arrives; own practice when there is none.
  const firstHospital = hospitals.data?.myHospitals[0]?.id ?? '';
  useEffect(() => {
    if (open) setWhere(firstHospital);
  }, [open, firstHospital]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const at = new Date(when);
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 60_000) {
      setWhenError(t('doctor.visit.whenFuture'));
      whenRef.current?.focus();
      return;
    }
    setWhenError(undefined);
    setFailure(undefined);
    try {
      await create({
        variables: {
          input: {
            patientId,
            type,
            occurredAt: at.toISOString(),
            ...(staff ? { doctorId: doctorId || null } : { hospitalId: where || null }),
            chiefComplaint: reason.trim() || null,
            notes: notes.trim() || null,
          },
        },
      });
      onSaved(t('doctor.record.visitSaved'));
      onClose();
    } catch (err) {
      handle(err, { occurredAt: (m) => (setWhenError(m), whenRef.current?.focus()), doctorId: (m) => setFailure(m) });
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={t('doctor.visit.title')} description={t('doctor.visit.description')} footer={<Footer form="visit-form" label={t('doctor.visit.save')} loading={loading} onClose={onClose} />}>
      <form id="visit-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <SaveFailure message={failure} />
        <SelectField label={t('doctor.visit.type')} value={type} onChange={(e) => setType(e.target.value as EncounterType)}>
          {ENCOUNTER_TYPES.map((v) => (
            <option key={v} value={v}>
              {t(`record.encounterType.${v}`)}
            </option>
          ))}
        </SelectField>
        <TextField ref={whenRef} type="datetime-local" label={t('doctor.visit.when')} value={when} max={localInput(new Date())} onChange={(e) => setWhen(e.target.value)} error={whenError} />
        {staff ? (
          <SelectField label={t('doctor.visit.attending')} hint={hospitals.data?.myHospitals[0] ? t('doctor.visit.attendingHint', { hospital: hospitals.data.myHospitals[0].name }) : undefined} optional value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">{t('doctor.visit.noAttending')}</option>
            {(doctors.data?.doctors ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {t('doctor.visit.doctorOption', { name: d.fullName, specialty: d.specialty })}
              </option>
            ))}
          </SelectField>
        ) : (
          <SelectField label={t('doctor.visit.where')} value={where} onChange={(e) => setWhere(e.target.value)}>
            {(hospitals.data?.myHospitals ?? []).map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
            <option value="">{t('doctor.visit.ownPractice')}</option>
          </SelectField>
        )}
        <TextField label={t('doctor.visit.reason')} hint={t('doctor.visit.reasonHint')} optional value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        <TextAreaField label={t('doctor.visit.notes')} optional value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} />
      </form>
    </Dialog>
  );
}

// ── Diagnosis ─────────────────────────────────────────────────────────────

export function DiagnosisDialog({ open, onClose, onSaved, patientId, visits }: Common & { patientId: string; visits: RecordEncounterFieldsFragment[] }) {
  const { t } = useTranslation();
  const [what, setWhat] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<DiagnosisStatus>('provisional');
  const [visit, setVisit] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<{ what?: string; code?: string }>({});
  const whatRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const { failure, setFailure, handle } = useSaveError();
  const [add, { loading }] = useMutation(AddDiagnosisMutation, refetch);
  const recent = [...visits].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 20);

  useEffect(() => {
    if (!open) return;
    setWhat('');
    setCode('');
    setStatus('provisional');
    setVisit(recent[0]?.id ?? '');
    setNotes('');
    setErrors({});
    setFailure(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when the dialog opens
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const icd = code.trim().toUpperCase();
    const next = {
      what: what.trim() ? undefined : t('doctor.diagnosis.whatMissing'),
      code: icd && !ICD10.test(icd) ? t('doctor.diagnosis.codeInvalid') : undefined,
    };
    setErrors(next);
    if (next.what) return whatRef.current?.focus();
    if (next.code) return codeRef.current?.focus();
    setFailure(undefined);
    try {
      await add({ variables: { input: { patientId, description: what.trim(), icd10Code: icd || null, status, encounterId: visit || null, notes: notes.trim() || null } } });
      onSaved(t('doctor.record.diagnosisSaved'));
      onClose();
    } catch (err) {
      handle(err, {
        description: (m) => (setErrors((x) => ({ ...x, what: m })), whatRef.current?.focus()),
        icd10Code: (m) => (setErrors((x) => ({ ...x, code: m })), codeRef.current?.focus()),
      });
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={t('doctor.diagnosis.title')} description={t('doctor.diagnosis.description')} footer={<Footer form="diagnosis-form" label={t('doctor.diagnosis.save')} loading={loading} onClose={onClose} />}>
      <form id="diagnosis-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <SaveFailure message={failure} />
        <TextField ref={whatRef} label={t('doctor.diagnosis.what')} hint={t('doctor.diagnosis.whatHint')} value={what} onChange={(e) => setWhat(e.target.value)} error={errors.what} maxLength={500} />
        <TextField
          ref={codeRef}
          label={t('doctor.diagnosis.code')}
          hint={t('doctor.diagnosis.codeHint')}
          optional
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={errors.code}
          dir="ltr"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={10}
          className="max-w-48"
          inputClassName="tabular text-start uppercase"
        />
        <SelectField label={t('doctor.diagnosis.status')} value={status} onChange={(e) => setStatus(e.target.value as DiagnosisStatus)}>
          {(['provisional', 'confirmed'] as const).map((s) => (
            <option key={s} value={s}>
              {t(`record.diagnosisStatus.${s}`)}
            </option>
          ))}
        </SelectField>
        {recent.length > 0 && (
          <SelectField label={t('doctor.diagnosis.visit')} optional value={visit} onChange={(e) => setVisit(e.target.value)}>
            {recent.map((v) => (
              <option key={v.id} value={v.id}>
                {formatDate(v.occurredAt)}
                {v.chiefComplaint ? ` · ${v.chiefComplaint}` : ''}
              </option>
            ))}
            <option value="">{t('doctor.diagnosis.noVisit')}</option>
          </SelectField>
        )}
        <TextAreaField label={t('doctor.diagnosis.notes')} optional value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
      </form>
    </Dialog>
  );
}

export function DiagnosisStatusDialog({ diagnosis, onClose, onSaved }: { diagnosis: RecordDiagnosisFieldsFragment | null; onClose: () => void; onSaved: (message: string) => void }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<DiagnosisStatus>('confirmed');
  const [note, setNote] = useState('');
  const { failure, setFailure, handle } = useSaveError();
  const [update, { loading }] = useMutation(UpdateDiagnosisStatusMutation, refetch);

  useEffect(() => {
    if (!diagnosis) return;
    setStatus(diagnosis.status as DiagnosisStatus);
    setNote('');
    setFailure(undefined);
  }, [diagnosis, setFailure]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!diagnosis) return;
    setFailure(undefined);
    try {
      await update({ variables: { id: diagnosis.id, status, notes: note.trim() || null } });
      onSaved(t('doctor.record.statusSaved'));
      onClose();
    } catch (err) {
      handle(err, {});
    }
  };

  return (
    <Dialog
      open={diagnosis !== null}
      onClose={onClose}
      title={t('doctor.diagnosis.statusTitle')}
      description={diagnosis ? t('doctor.diagnosis.statusDescription', { diagnosis: diagnosis.description }) : undefined}
      footer={<Footer form="dx-status-form" label={t('doctor.diagnosis.statusSave')} loading={loading} onClose={onClose} />}
    >
      <form id="dx-status-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <SaveFailure message={failure} />
        <SelectField label={t('doctor.diagnosis.status')} value={status} onChange={(e) => setStatus(e.target.value as DiagnosisStatus)}>
          {DIAGNOSIS_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`record.diagnosisStatus.${s}`)}
            </option>
          ))}
        </SelectField>
        <TextAreaField label={t('doctor.diagnosis.statusNote')} optional value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
      </form>
    </Dialog>
  );
}

// ── Cancelling a prescription ─────────────────────────────────────────────

export function CancelPrescriptionDialog({ prescription, onClose, onSaved }: { prescription: { id: string; medicines: string } | null; onClose: () => void; onSaved: (message: string) => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const ref = useRef<HTMLTextAreaElement>(null);
  const { failure, setFailure, handle } = useSaveError();
  const [cancel, { loading }] = useMutation(CancelPrescriptionMutation, { refetchQueries: ['PatientRecord', 'MyIssuedPrescriptions'], awaitRefetchQueries: true });

  useEffect(() => {
    if (!prescription) return;
    setReason('');
    setError(undefined);
    setFailure(undefined);
  }, [prescription, setFailure]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!prescription) return;
    if (!reason.trim()) {
      setError(t('doctor.cancelRx.reasonMissing'));
      return ref.current?.focus();
    }
    setError(undefined);
    setFailure(undefined);
    try {
      await cancel({ variables: { id: prescription.id, reason: reason.trim() } });
      onSaved(t('doctor.record.cancelledRx'));
      onClose();
    } catch (err) {
      handle(err, { reason: (m) => (setError(m), ref.current?.focus()) });
    }
  };

  return (
    <Dialog
      open={prescription !== null}
      onClose={onClose}
      title={t('doctor.cancelRx.title')}
      description={prescription ? t('doctor.cancelRx.description', { medicines: prescription.medicines }) : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('doctor.cancelRx.keep')}
          </Button>
          <Button variant="danger" type="submit" form="cancel-rx-form" loading={loading}>
            {t('doctor.cancelRx.confirm')}
          </Button>
        </>
      }
    >
      <form id="cancel-rx-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <SaveFailure message={failure} />
        <TextAreaField ref={ref} label={t('doctor.cancelRx.reason')} hint={t('doctor.cancelRx.reasonHint')} value={reason} onChange={(e) => setReason(e.target.value)} error={error} maxLength={500} />
      </form>
    </Dialog>
  );
}
