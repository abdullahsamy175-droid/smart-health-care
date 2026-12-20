import { useMutation } from '@apollo/client/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CreateDepartmentMutation, CreateHospitalMutation, CreatePharmacyMutation } from '../../admin/documents';
import { emailProblem, normalizePhone, phoneProblem } from '../../auth/validation';
import { en } from '../../i18n/en';
import { readError } from '../../lib/errors';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { SelectField, TextField } from '../../ui/Field';

// Saved in English, as the rest of the directory is; shown in the reader's language.
const GOVERNORATES = Object.entries(en.governorates).filter(([code]) => code !== '88');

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

type Key = 'name' | 'licenseNumber' | 'governorate' | 'city' | 'address' | 'phone' | 'email';
const ORDER: Key[] = ['name', 'licenseNumber', 'governorate', 'city', 'address', 'phone', 'email'];
const EMPTY: Record<Key, string> = { name: '', licenseNumber: '', governorate: '', city: '', address: '', phone: '', email: '' };

/** A new hospital or pharmacy for the directory. */
export function FacilityDialog({ open, onClose, onSaved, kind }: Common & { kind: 'hospital' | 'pharmacy' }) {
  const { t } = useTranslation();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [failure, setFailure] = useState<string>();
  const fields = useRef<Partial<Record<Key, HTMLInputElement | HTMLSelectElement | null>>>({});
  const options = { refetchQueries: ['Facilities'], awaitRefetchQueries: true };
  const [createHospital, hospitalState] = useMutation(CreateHospitalMutation, options);
  const [createPharmacy, pharmacyState] = useMutation(CreatePharmacyMutation, options);

  useEffect(() => {
    if (!open) return;
    setValues(EMPTY);
    setErrors({});
    setFailure(undefined);
  }, [open]);

  const bind = (key: Key) => ({
    ref: (el: HTMLInputElement | HTMLSelectElement | null) => {
      fields.current[key] = el;
    },
    value: values[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
    error: errors[key],
  });
  const show = (found: Partial<Record<Key, string>>) => {
    setErrors(found);
    const first = ORDER.find((k) => found[k]);
    if (first) fields.current[first]?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(undefined);
    const found: Partial<Record<Key, string>> = {};
    if (!values.name.trim()) found.name = t('admin.facilities.form.errors.name');
    if (!values.licenseNumber.trim()) found.licenseNumber = t('admin.facilities.form.errors.license');
    if (!values.governorate) found.governorate = t('admin.facilities.form.errors.governorate');
    if (!values.city.trim()) found.city = t('admin.facilities.form.errors.city');
    if (phoneProblem(values.phone)) found.phone = t('auth.errors.phoneInvalid');
    if (kind === 'hospital' && values.email.trim() && emailProblem(values.email)) found.email = t('admin.facilities.form.errors.email');
    if (Object.keys(found).length) return show(found);
    setErrors({});
    const text = (v: string) => v.trim() || null;
    const common = {
      name: values.name.trim(),
      licenseNumber: values.licenseNumber.trim(),
      governorate: values.governorate,
      city: values.city.trim(),
      address: text(values.address),
      phone: values.phone ? normalizePhone(values.phone) : null,
    };
    try {
      if (kind === 'hospital') await createHospital({ variables: { input: { ...common, email: text(values.email)?.toLowerCase() ?? null } } });
      else await createPharmacy({ variables: { input: common } });
      onSaved(t('admin.facilities.form.added', { name: common.name }));
      onClose();
    } catch (err) {
      const problem = readError(err);
      const field = problem.field as Key | undefined;
      if (field && ORDER.includes(field)) show({ [field]: problem.message });
      else setFailure(problem.code === 'NETWORK' ? t('auth.errors.network') : problem.message);
    }
  };

  const formId = `${kind}-form`;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={kind === 'hospital' ? t('admin.facilities.form.hospitalTitle') : t('admin.facilities.form.pharmacyTitle')}
      description={t('admin.facilities.form.description')}
      footer={<Footer form={formId} label={t('admin.facilities.form.save')} loading={hospitalState.loading || pharmacyState.loading} onClose={onClose} />}
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        {failure && (
          <Alert tone="critical" title={t('common.saveFailed')} announce>
            {failure}
          </Alert>
        )}
        <TextField {...bind('name')} label={t('admin.facilities.form.name')} autoComplete="off" maxLength={200} />
        <TextField {...bind('licenseNumber')} label={t('admin.facilities.form.license')} autoComplete="off" maxLength={50} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField {...bind('governorate')} label={t('admin.facilities.form.governorate')}>
            <option value="">{t('admin.facilities.form.chooseGovernorate')}</option>
            {GOVERNORATES.map(([code, name]) => (
              <option key={code} value={name}>
                {t(`governorates.${code}` as 'governorates.01')}
              </option>
            ))}
          </SelectField>
          <TextField {...bind('city')} label={t('admin.facilities.form.city')} autoComplete="off" maxLength={100} />
        </div>
        <TextField {...bind('address')} label={t('admin.facilities.form.address')} optional autoComplete="off" maxLength={300} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField {...bind('phone')} type="tel" label={t('admin.facilities.form.phone')} optional autoComplete="off" inputMode="tel" dir="ltr" inputClassName="text-start" maxLength={20} />
          {kind === 'hospital' && <TextField {...bind('email')} type="email" label={t('admin.facilities.form.email')} optional autoComplete="off" dir="ltr" inputClassName="text-start" maxLength={254} />}
        </div>
      </form>
    </Dialog>
  );
}

/** A department (ward or clinic) of a hospital. */
export function DepartmentDialog({ open, onClose, onSaved, hospital }: Common & { hospital: { id: string; name: string } }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const [create, { loading }] = useMutation(CreateDepartmentMutation, { refetchQueries: ['Facilities'], awaitRefetchQueries: true });

  useEffect(() => {
    if (!open) return;
    setName('');
    setError(undefined);
    setFailure(undefined);
  }, [open, hospital.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(undefined);
    if (!name.trim()) {
      setError(t('admin.facilities.department.missing'));
      input.current?.focus();
      return;
    }
    setError(undefined);
    try {
      await create({ variables: { hospitalId: hospital.id, name: name.trim() } });
      onSaved(t('admin.facilities.department.added', { name: name.trim(), hospital: hospital.name }));
      onClose();
    } catch (err) {
      const problem = readError(err);
      if (problem.field === 'name') {
        setError(problem.message);
        input.current?.focus();
      } else setFailure(problem.code === 'NETWORK' ? t('auth.errors.network') : problem.message);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('admin.facilities.department.title')}
      description={t('admin.facilities.department.description', { hospital: hospital.name })}
      footer={<Footer form="department-form" label={t('admin.facilities.department.save')} loading={loading} onClose={onClose} />}
    >
      <form id="department-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {failure && (
          <Alert tone="critical" title={t('common.saveFailed')} announce>
            {failure}
          </Alert>
        )}
        <TextField ref={input} label={t('admin.facilities.department.name')} value={name} onChange={(e) => setName(e.target.value)} error={error} autoComplete="off" maxLength={100} />
      </form>
    </Dialog>
  );
}
