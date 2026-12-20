import { useMutation } from '@apollo/client/react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizePhone, phoneProblem } from '../../auth/validation';
import type { MyRecordQuery as MyRecordResult } from '../../gql/graphql';
import { en } from '../../i18n/en';
import { readError } from '../../lib/errors';
import { UpdateMyProfileMutation } from '../../patient/documents';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { SelectField, TextField } from '../../ui/Field';

type Demographics = NonNullable<MyRecordResult['myRecord']['demographics']>;
type FieldName = 'phone' | 'address' | 'governorate' | 'emergencyContactName' | 'emergencyContactPhone' | 'emergencyContactRelation';

/*
 * Governorates are stored by their English name (as the seed and hospital intake do), so the
 * value is the same whichever language the patient reads the list in. "Born abroad" is a
 * National ID code, not somewhere to live.
 */
const GOVERNORATES = Object.entries(en.governorates).filter(([code]) => code !== '88');

export function ContactDialog({ open, onClose, demographics, onSaved }: { open: boolean; onClose: () => void; demographics: Demographics; onSaved: () => void }) {
  const { t } = useTranslation();
  const initial = (): Record<FieldName, string> => ({
    phone: demographics.phone ?? '',
    address: demographics.address ?? '',
    governorate: demographics.governorate ?? '',
    emergencyContactName: demographics.emergencyContact?.name ?? '',
    emergencyContactPhone: demographics.emergencyContact?.phone ?? '',
    emergencyContactRelation: demographics.emergencyContact?.relation ?? '',
  });
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [save, { loading }] = useMutation(UpdateMyProfileMutation);
  const form = useRef<HTMLFormElement>(null);
  const focus = (field: FieldName) => (form.current?.elements.namedItem(field) as HTMLElement | null)?.focus();
  const set = (key: FieldName) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const close = () => {
    setValues(initial());
    setErrors({});
    setFailure(null);
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const next: Partial<Record<FieldName, string>> = {};
    for (const key of ['phone', 'emergencyContactPhone'] as const) {
      const problem = phoneProblem(values[key]);
      if (problem) next[key] = t(`auth.errors.${problem}`);
    }
    setErrors(next);
    const first = (Object.keys(next) as FieldName[])[0];
    if (first) return focus(first);
    const text = (v: string) => v.trim() || null;
    try {
      await save({
        variables: {
          input: {
            phone: normalizePhone(values.phone) || null,
            address: text(values.address),
            governorate: text(values.governorate),
            emergencyContactName: text(values.emergencyContactName),
            emergencyContactPhone: normalizePhone(values.emergencyContactPhone) || null,
            emergencyContactRelation: text(values.emergencyContactRelation),
          },
        },
      });
      onSaved();
      onClose();
    } catch (error) {
      const info = readError(error);
      const field = info.field as FieldName | undefined;
      if (info.code === 'BAD_USER_INPUT' && field && field in values) {
        setErrors({ [field]: info.message });
        focus(field);
      } else setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('record.editContact')}
      description={t('record.editContactIntro')}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="contact-form" loading={loading}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form ref={form} id="contact-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {failure && <Alert tone="critical" title={t('common.saveFailed')} announce>{failure}</Alert>}
        <TextField name="phone" label={t('record.phone')} optional type="tel" dir="ltr" autoComplete="tel" value={values.phone} onChange={set('phone')} error={errors.phone} />
        <TextField name="address" label={t('record.address')} optional autoComplete="street-address" value={values.address} onChange={set('address')} error={errors.address} />
        <SelectField name="governorate" label={t('record.governorate')} optional value={values.governorate} onChange={set('governorate')} error={errors.governorate}>
          <option value="">{t('common.notRecorded')}</option>
          {GOVERNORATES.map(([code, name]) => (
            <option key={code} value={name}>
              {t(`governorates.${code}` as 'governorates.01')}
            </option>
          ))}
        </SelectField>
        <fieldset className="flex flex-col gap-4 border-t border-line pt-4">
          <legend className="float-start mb-1 text-[0.9375rem] font-semibold text-ink">{t('record.emergencyContact')}</legend>
          <TextField name="emergencyContactName" label={t('record.emergencyName')} optional autoComplete="off" value={values.emergencyContactName} onChange={set('emergencyContactName')} error={errors.emergencyContactName} />
          <TextField name="emergencyContactPhone" label={t('record.emergencyPhone')} optional type="tel" dir="ltr" autoComplete="off" value={values.emergencyContactPhone} onChange={set('emergencyContactPhone')} error={errors.emergencyContactPhone} />
          <TextField name="emergencyContactRelation" label={t('record.emergencyRelation')} optional autoComplete="off" value={values.emergencyContactRelation} onChange={set('emergencyContactRelation')} error={errors.emergencyContactRelation} />
        </fieldset>
      </form>
    </Dialog>
  );
}
