import { useApolloClient, useMutation } from '@apollo/client/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizePhone, phoneProblem } from '../../auth/validation';
import type { RecordDemographicsFieldsFragment } from '../../gql/graphql';
import { BLOOD_TYPES, type BloodType } from '../../hospital/bloodTypes';
import { UpdatePatientDetailsMutation } from '../../hospital/documents';
import { readError } from '../../lib/errors';
import { MAX_UPLOAD_MB, UPLOAD_ACCEPT, uploadProblem, uploadRecordFile, UploadError } from '../../lib/upload';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { FileField, SelectField, TextField } from '../../ui/Field';

interface Common {
  open: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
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

/** An upload's failure in plain words: the file's own problem, the network, or the server's message. */
export function useUploadMessage() {
  const { t } = useTranslation();
  return (err: unknown) => {
    if (err instanceof UploadError) {
      if (err.code === 'NETWORK') return t('auth.errors.network');
      if (err.code === 'PAYLOAD_TOO_LARGE') return t('hospital.file.tooBig', { mb: MAX_UPLOAD_MB });
      if (err.code === 'UNSUPPORTED_MEDIA_TYPE') return t('hospital.file.wrongType');
      return err.message || t('hospital.file.failed');
    }
    return readError(err).message;
  };
}

/** A scan or letter added to the patient's documents. */
export function UploadDocumentDialog({ open, onClose, onSaved, patientId }: Common & { patientId: string }) {
  const { t } = useTranslation();
  const client = useApolloClient();
  const uploadMessage = useUploadMessage();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setError(undefined);
    setFailure(undefined);
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(undefined);
    const problem = file ? uploadProblem(file) : 'missing';
    if (problem) {
      setError(problem === 'missing' ? t('hospital.file.missing') : problem === 'fileType' ? t('hospital.file.wrongType') : t('hospital.file.tooBig', { mb: MAX_UPLOAD_MB }));
      input.current?.focus();
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const stored = await uploadRecordFile(patientId, 'documents', file!);
      await client.refetchQueries({ include: ['PatientRecord'] });
      onSaved(t('hospital.upload.saved', { name: stored.originalName }));
      onClose();
    } catch (err) {
      setFailure(uploadMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={t('hospital.upload.title')} description={t('hospital.upload.description')} footer={<Footer form="upload-form" label={t('hospital.upload.save')} loading={busy} onClose={onClose} />}>
      <form id="upload-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {failure && (
          <Alert tone="critical" title={t('hospital.file.failed')} announce>
            {failure}
          </Alert>
        )}
        <FileField
          ref={input}
          label={t('hospital.file.label')}
          hint={t('hospital.file.hint', { mb: MAX_UPLOAD_MB })}
          accept={UPLOAD_ACCEPT}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setError(undefined);
          }}
          error={error}
        />
      </form>
    </Dialog>
  );
}

type Details = { phone: string; bloodType: BloodType; governorate: string; address: string; contactName: string; contactPhone: string; contactRelation: string };
const SERVER_FIELD: Record<string, keyof Details> = {
  phone: 'phone',
  governorate: 'governorate',
  address: 'address',
  emergencyContactName: 'contactName',
  emergencyContactPhone: 'contactPhone',
  emergencyContactRelation: 'contactRelation',
};

/** Contact details and blood type. Name, birth date, sex and National ID come from the ID card and aren't changed here. */
export function PatientDetailsDialog({ open, onClose, onSaved, patient }: Common & { patient: RecordDemographicsFieldsFragment }) {
  const { t } = useTranslation();
  const [form, setForm] = useState<Details>(() => fromPatient(patient));
  const [errors, setErrors] = useState<Partial<Record<keyof Details, string>>>({});
  const [failure, setFailure] = useState<string>();
  const refs = useRef<Partial<Record<keyof Details, HTMLInputElement | null>>>({});
  const [save, { loading }] = useMutation(UpdatePatientDetailsMutation, { refetchQueries: ['PatientRecord'], awaitRefetchQueries: true });

  useEffect(() => {
    if (!open) return;
    setForm(fromPatient(patient));
    setErrors({});
    setFailure(undefined);
  }, [open, patient]);

  const set = (key: keyof Details) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const ref = (key: keyof Details) => (el: HTMLInputElement | null) => {
    refs.current[key] = el;
  };
  const show = (found: Partial<Record<keyof Details, string>>) => {
    setErrors(found);
    const first = (['phone', 'governorate', 'address', 'contactName', 'contactPhone', 'contactRelation'] as const).find((k) => found[k]);
    if (first) refs.current[first]?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(undefined);
    const found: Partial<Record<keyof Details, string>> = {};
    if (phoneProblem(form.phone)) found.phone = t('auth.errors.phoneInvalid');
    if (phoneProblem(form.contactPhone)) found.contactPhone = t('auth.errors.phoneInvalid');
    if (Object.keys(found).length) return show(found);
    setErrors({});
    const text = (v: string) => v.trim() || null;
    try {
      await save({
        variables: {
          patientId: patient.patientId,
          input: {
            phone: form.phone ? normalizePhone(form.phone) : null,
            bloodType: form.bloodType,
            governorate: text(form.governorate),
            address: text(form.address),
            emergencyContactName: text(form.contactName),
            emergencyContactPhone: form.contactPhone ? normalizePhone(form.contactPhone) : null,
            emergencyContactRelation: text(form.contactRelation),
          },
        },
      });
      onSaved(t('hospital.details.saved'));
      onClose();
    } catch (err) {
      const problem = readError(err);
      const field = SERVER_FIELD[problem.field ?? ''];
      if (field) show({ [field]: problem.message });
      else setFailure(problem.code === 'NETWORK' ? t('auth.errors.network') : problem.message);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={t('hospital.details.title')} description={t('hospital.details.description')} footer={<Footer form="details-form" label={t('hospital.details.save')} loading={loading} onClose={onClose} />}>
      <form id="details-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {failure && (
          <Alert tone="critical" title={t('common.saveFailed')} announce>
            {failure}
          </Alert>
        )}
        <TextField ref={ref('phone')} type="tel" label={t('hospital.register.phone')} optional value={form.phone} onChange={set('phone')} error={errors.phone} inputMode="tel" dir="ltr" inputClassName="text-start" autoComplete="off" maxLength={20} />
        <SelectField label={t('hospital.register.bloodType')} value={form.bloodType} onChange={(e) => setForm((f) => ({ ...f, bloodType: e.target.value as BloodType }))}>
          {BLOOD_TYPES.map((b) => (
            <option key={b} value={b}>
              {b === 'unknown' ? t('hospital.register.bloodUnknown') : b}
            </option>
          ))}
        </SelectField>
        <TextField ref={ref('governorate')} label={t('hospital.register.governorate')} optional value={form.governorate} onChange={set('governorate')} error={errors.governorate} autoComplete="off" maxLength={100} />
        <TextField ref={ref('address')} label={t('hospital.register.address')} optional value={form.address} onChange={set('address')} error={errors.address} autoComplete="off" maxLength={500} />
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 font-semibold">{t('hospital.register.contactHeading')}</legend>
          <TextField ref={ref('contactName')} label={t('hospital.register.contactName')} optional value={form.contactName} onChange={set('contactName')} error={errors.contactName} autoComplete="off" maxLength={200} />
          <TextField ref={ref('contactPhone')} type="tel" label={t('hospital.register.contactPhone')} optional value={form.contactPhone} onChange={set('contactPhone')} error={errors.contactPhone} inputMode="tel" dir="ltr" inputClassName="text-start" autoComplete="off" maxLength={20} />
          <TextField ref={ref('contactRelation')} label={t('hospital.register.contactRelation')} optional value={form.contactRelation} onChange={set('contactRelation')} error={errors.contactRelation} autoComplete="off" maxLength={50} />
        </fieldset>
      </form>
    </Dialog>
  );
}

function fromPatient(p: RecordDemographicsFieldsFragment): Details {
  return {
    phone: p.phone ?? '',
    bloodType: (BLOOD_TYPES as readonly string[]).includes(p.bloodType ?? '') ? (p.bloodType as BloodType) : 'unknown',
    governorate: p.governorate ?? '',
    address: p.address ?? '',
    contactName: p.emergencyContact?.name ?? '',
    contactPhone: p.emergencyContact?.phone ?? '',
    contactRelation: p.emergencyContact?.relation ?? '',
  };
}
