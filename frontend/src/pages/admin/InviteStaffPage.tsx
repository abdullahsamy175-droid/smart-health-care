import { useMutation, useQuery } from '@apollo/client/react';
import { ArrowLeft, Send } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { CreateStaffAccountMutation, FacilitiesQuery } from '../../admin/documents';
import { PageHeader } from '../../app/PageHeader';
import { emailProblem, normalizePhone, phoneProblem } from '../../auth/validation';
import type { StaffRole } from '../../gql/graphql';
import { readError } from '../../lib/errors';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { CheckboxField, SelectField, TextField } from '../../ui/Field';

const ROLES: StaffRole[] = ['doctor', 'hospital_staff', 'pharmacist', 'admin'];
type Key = 'fullName' | 'email' | 'phone' | 'specialty' | 'licenseNumber' | 'hospitalId' | 'pharmacyId' | 'jobTitle';
type Values = Record<Key, string>;
const ORDER: Key[] = ['fullName', 'email', 'phone', 'specialty', 'licenseNumber', 'hospitalId', 'jobTitle', 'pharmacyId'];
const EMPTY: Values = { fullName: '', email: '', phone: '', specialty: '', licenseNumber: '', hospitalId: '', pharmacyId: '', jobTitle: '' };

/** Invites a doctor, hospital staff member, pharmacist or administrator. They set their own password. */
export function InviteStaffPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const facilities = useQuery(FacilitiesQuery);
  const [invite, { loading }] = useMutation(CreateStaffAccountMutation, { refetchQueries: ['StaffAccounts'] });
  const [role, setRole] = useState<StaffRole>('doctor');
  const [values, setValues] = useState<Values>(EMPTY);
  const [hospitalIds, setHospitalIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [failure, setFailure] = useState<string>();
  const fields = useRef<Partial<Record<Key, HTMLInputElement | HTMLSelectElement | null>>>({});
  const hospitals = facilities.data?.hospitals ?? [];
  const pharmacies = facilities.data?.pharmacies ?? [];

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
    if (!values.fullName.trim()) found.fullName = t('admin.invite.errors.fullName');
    const emailIssue = emailProblem(values.email);
    if (emailIssue) found.email = emailIssue === 'emailMissing' ? t('admin.invite.errors.email') : t(`auth.errors.${emailIssue}`);
    if (phoneProblem(values.phone)) found.phone = t('auth.errors.phoneInvalid');
    if (role === 'doctor') {
      if (!values.specialty.trim()) found.specialty = t('admin.invite.errors.specialty');
      if (!values.licenseNumber.trim()) found.licenseNumber = t('admin.invite.errors.doctorLicense');
    }
    if (role === 'hospital_staff' && !values.hospitalId) found.hospitalId = t('admin.invite.errors.hospital');
    if (role === 'pharmacist' && !values.pharmacyId) found.pharmacyId = t('admin.invite.errors.pharmacy');
    if (Object.keys(found).length) return show(found);
    setErrors({});

    const text = (v: string) => v.trim() || null;
    const email = values.email.trim().toLowerCase();
    try {
      await invite({
        variables: {
          input: {
            role,
            email,
            fullName: values.fullName.trim(),
            phone: values.phone ? normalizePhone(values.phone) : null,
            ...(role === 'doctor' && { specialty: values.specialty.trim(), licenseNumber: values.licenseNumber.trim(), hospitalIds }),
            ...(role === 'hospital_staff' && { hospitalId: values.hospitalId, jobTitle: text(values.jobTitle) }),
            ...(role === 'pharmacist' && { pharmacyId: values.pharmacyId, licenseNumber: text(values.licenseNumber) }),
          },
        },
      });
      navigate('/admin', { state: { notice: t('admin.invite.sent', { email }) } });
    } catch (err) {
      const problem = readError(err);
      const field = problem.field as Key | undefined;
      if (field && ORDER.includes(field)) show({ [field]: problem.message });
      else setFailure(problem.code === 'NETWORK' ? t('auth.errors.network') : problem.message);
    }
  };

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Link to="/admin" className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-id-800 underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
        {t('admin.invite.back')}
      </Link>
      <PageHeader title={t('admin.invite.title')} description={t('admin.invite.intro')} />
      <form noValidate onSubmit={submit} className="flex flex-col gap-6">
        {failure && (
          <Alert tone="critical" title={t('common.saveFailed')} announce>
            {failure}
          </Alert>
        )}
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-semibold text-ink">{t('admin.invite.role')}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {ROLES.map((r) => (
              <label
                key={r}
                className={cx(
                  'flex cursor-pointer items-start gap-3 rounded-md border bg-surface p-3.5 transition-colors',
                  role === r ? 'border-id-700 ring-1 ring-id-700' : 'border-line hover:border-line-strong',
                )}
              >
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-1 size-4 shrink-0 accent-id-700" />
                <span>
                  <span className="block font-medium text-ink">{t(`roles.${r}`)}</span>
                  <span className="block text-sm text-ink-muted">{t(`admin.invite.roles.${r}`)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-4">
          <TextField {...bind('fullName')} label={t('admin.invite.fullName')} hint={t('admin.invite.fullNameHint')} autoComplete="off" maxLength={200} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField {...bind('email')} type="email" label={t('admin.invite.email')} autoComplete="off" dir="ltr" inputClassName="text-start" maxLength={254} />
            <TextField {...bind('phone')} type="tel" label={t('admin.invite.phone')} optional autoComplete="off" inputMode="tel" dir="ltr" inputClassName="text-start" maxLength={20} />
          </div>
        </div>

        {role === 'doctor' && (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField {...bind('specialty')} label={t('admin.invite.specialty')} autoComplete="off" maxLength={100} />
              <TextField {...bind('licenseNumber')} label={t('admin.invite.doctorLicense')} autoComplete="off" maxLength={50} />
            </div>
            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-1 text-[0.9375rem] font-semibold text-ink">
                {t('admin.invite.hospitals')} <span className="font-normal text-ink-muted">{t('common.optional')}</span>
              </legend>
              <p className="-mt-1 text-sm text-ink-muted">{t('admin.invite.hospitalsHint')}</p>
              {hospitals.map((h) => (
                <CheckboxField
                  key={h.id}
                  label={h.name}
                  checked={hospitalIds.includes(h.id)}
                  onChange={(e) => setHospitalIds((ids) => (e.target.checked ? [...ids, h.id] : ids.filter((id) => id !== h.id)))}
                />
              ))}
            </fieldset>
          </div>
        )}

        {role === 'hospital_staff' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField {...bind('hospitalId')} label={t('admin.invite.hospital')}>
              <option value="">{t('admin.invite.chooseHospital')}</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </SelectField>
            <TextField {...bind('jobTitle')} label={t('admin.invite.jobTitle')} optional autoComplete="off" maxLength={100} />
          </div>
        )}

        {role === 'pharmacist' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField {...bind('pharmacyId')} label={t('admin.invite.pharmacy')}>
              <option value="">{t('admin.invite.choosePharmacy')}</option>
              {pharmacies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectField>
            <TextField {...bind('licenseNumber')} label={t('admin.invite.pharmacistLicense')} optional autoComplete="off" maxLength={50} />
          </div>
        )}

        {role === 'admin' && <Alert tone="warning" title={t('admin.invite.adminWarning')} />}

        <Button type="submit" icon={Send} loading={loading} className="self-start">
          {t('admin.invite.submit')}
        </Button>
      </form>
    </div>
  );
}
