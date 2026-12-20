import { useMutation } from '@apollo/client/react';
import { Siren } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { BreakGlassMutation } from '../../doctor/documents';
import { readError } from '../../lib/errors';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { SelectField, TextAreaField } from '../../ui/Field';

/** Minutes a doctor can choose; the server allows 5 to 240 and defaults to 60. */
const DURATIONS = [15, 30, 60, 120, 240] as const;

export interface BreakGlassTarget {
  patientId: string;
  /** The patient's name when the doctor may already see it, else null. */
  name: string | null;
  /** Last four digits of the National ID the doctor typed, to confirm it's the right person. */
  last4?: string;
}

/**
 * Emergency access: a reason and a duration, then the record opens. The reason is the point of
 * the screen (the patient and an administrator read it), so it comes first and is required.
 */
export function BreakGlassDialog({ target, onClose }: { target: BreakGlassTarget | null; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const [breakGlass, { loading }] = useMutation(BreakGlassMutation);

  useEffect(() => {
    if (target) {
      setReason('');
      setMinutes(60);
      setError(undefined);
      setFailure(undefined);
    }
  }, [target]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    if (reason.trim().length < 10) {
      setError(t('doctor.emergency.reasonShort'));
      reasonRef.current?.focus();
      return;
    }
    setError(undefined);
    setFailure(undefined);
    try {
      await breakGlass({ variables: { patientId: target.patientId, reason: reason.trim(), durationMinutes: minutes } });
      onClose();
      navigate(`/doctor/patients/${target.patientId}`);
    } catch (err) {
      const info = readError(err);
      if (info.field === 'reason') {
        setError(info.message);
        reasonRef.current?.focus();
      } else setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  const label = (m: number) => (m < 60 ? t('doctor.emergency.minutes', { count: m }) : t('doctor.emergency.hours', { count: m / 60 }));

  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={t('doctor.emergency.dialogTitle')}
      description={t('doctor.emergency.rules')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" icon={Siren} type="submit" form="break-glass-form" loading={loading}>
            {t('doctor.emergency.confirm')}
          </Button>
        </>
      }
    >
      {target && (
        <form id="break-glass-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
          {(target.name || target.last4) && (
            <p className="font-medium">{target.name ? t('doctor.emergency.dialogPatient', { name: target.name }) : t('doctor.emergency.dialogPatientUnknown', { last4: target.last4 ?? '' })}</p>
          )}
          {failure && <Alert tone="critical" title={t('common.saveFailed')} announce>{failure}</Alert>}
          <TextAreaField
            ref={reasonRef}
            label={t('doctor.emergency.reason')}
            hint={t('doctor.emergency.reasonHint')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={error}
            maxLength={1000}
          />
          <SelectField label={t('doctor.emergency.duration')} value={String(minutes)} onChange={(e) => setMinutes(Number(e.target.value))}>
            {DURATIONS.map((m) => (
              <option key={m} value={m}>
                {label(m)}
              </option>
            ))}
          </SelectField>
        </form>
      )}
    </Dialog>
  );
}
