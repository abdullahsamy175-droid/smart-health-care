import { useMutation } from '@apollo/client/react';
import { ShieldCheck, UserPlus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { RegisterPatientMutation } from '../../auth/documents';
import { emailProblem, nationalIdProblem, newPasswordProblem, normalizeDigits, normalizePhone, phoneProblem } from '../../auth/validation';
import { readError } from '../../lib/errors';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { CheckboxField, PasswordField, TextField } from '../../ui/Field';
import { NationalId } from '../../ui/NationalId';
import { AuthLayout, AuthLink } from './AuthLayout';

const FIELDS = ['nationalId', 'firstName', 'lastName', 'email', 'phone', 'password', 'consentToDataAggregation'] as const;
type Field = (typeof FIELDS)[number];
type Values = Record<Exclude<Field, 'consentToDataAggregation'>, string> & { consentToDataAggregation: boolean };
type Errors = Partial<Record<Field, string>>;

/** A patient creates their account with their National ID, then confirms their email. */
export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [values, setValues] = useState<Values>({ nationalId: '', firstName: '', lastName: '', email: '', phone: '', password: '', consentToDataAggregation: false });
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [register, { loading }] = useMutation(RegisterPatientMutation);
  const inputs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const bind = (field: Field) => (el: HTMLInputElement | null) => {
    inputs.current[field] = el;
  };

  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));
  const nationalId = normalizeDigits(values.nationalId);
  const idLooksRight = nationalId.length === 14 && !nationalIdProblem(nationalId);

  const validate = (): Errors => {
    const nid = nationalIdProblem(values.nationalId);
    const email = emailProblem(values.email);
    const password = newPasswordProblem(values.password);
    const phoneError = phoneProblem(values.phone);
    const phone = phoneError && t(`auth.errors.${phoneError}`);
    return {
      nationalId: nid && t(`auth.errors.${nid}`),
      firstName: values.firstName.trim() ? undefined : t('auth.errors.firstNameMissing'),
      lastName: values.lastName.trim() ? undefined : t('auth.errors.lastNameMissing'),
      email: email && t(`auth.errors.${email}`),
      phone,
      password: password && t(`auth.errors.${password}`),
      consentToDataAggregation: values.consentToDataAggregation ? undefined : t('auth.errors.consentMissing'),
    };
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const next = validate();
    setErrors(next);
    const first = FIELDS.find((f) => next[f]);
    if (first) return inputs.current[first]?.focus();
    try {
      const { data } = await register({
        variables: {
          input: {
            nationalId,
            firstName: values.firstName.trim(),
            lastName: values.lastName.trim(),
            email: values.email.trim(),
            phone: normalizePhone(values.phone) || undefined,
            password: values.password,
            consentToDataAggregation: values.consentToDataAggregation,
          },
        },
      });
      navigate('/verify-email', { state: { email: values.email.trim(), message: data?.registerPatient.message } });
    } catch (error) {
      const info = readError(error);
      const field = FIELDS.find((f) => f === info.field);
      if (info.code === 'BAD_USER_INPUT' && field) {
        setErrors({ [field]: info.message });
        inputs.current[field]?.focus();
      } else setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <AuthLayout
      wide
      title={t('auth.register.title')}
      intro={t('auth.register.intro')}
      footer={
        <p>
          <Trans i18nKey="auth.register.haveAccount" components={{ to: <AuthLink to="/sign-in" /> }} />
        </p>
      }
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        {failure && <Alert tone="critical" title={failure} announce />}

        <div className="flex flex-col gap-3">
          <TextField
            ref={bind('nationalId')}
            label={t('auth.fields.nationalId')}
            hint={t('auth.register.nationalIdHint')}
            inputMode="numeric" dir="ltr"
            autoComplete="off"
            maxLength={20}
            className="tabular"
            value={values.nationalId}
            onChange={(e) => set('nationalId', e.target.value)}
            error={errors.nationalId}
          />
          {idLooksRight && (
            <div className="rounded-md border border-id-200 bg-id-50 px-4 py-3">
              <p className="text-sm font-medium text-ink">{t('auth.register.checkId')}</p>
              <NationalId className="mt-3" value={nationalId} />
            </div>
          )}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <TextField ref={bind('firstName')} label={t('auth.fields.firstName')} autoComplete="given-name" value={values.firstName} onChange={(e) => set('firstName', e.target.value)} error={errors.firstName} />
          <TextField ref={bind('lastName')} label={t('auth.fields.lastName')} autoComplete="family-name" value={values.lastName} onChange={(e) => set('lastName', e.target.value)} error={errors.lastName} />
        </div>
        <TextField
          ref={bind('email')}
          label={t('auth.fields.email')}
          hint={t('auth.register.emailHint')}
          type="email" dir="ltr"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={values.email}
          onChange={(e) => set('email', e.target.value)}
          error={errors.email}
        />
        <TextField ref={bind('phone')} label={t('auth.fields.phone')} optional type="tel" dir="ltr" autoComplete="tel" value={values.phone} onChange={(e) => set('phone', e.target.value)} error={errors.phone} />
        <PasswordField
          ref={bind('password')}
          label={t('auth.fields.newPassword')}
          hint={t('auth.passwordHint')}
          autoComplete="new-password"
          value={values.password}
          onChange={(e) => set('password', e.target.value)}
          error={errors.password}
        />
        <CheckboxField
          ref={bind('consentToDataAggregation')}
          required
          checked={values.consentToDataAggregation}
          onChange={(e) => set('consentToDataAggregation', e.target.checked)}
          error={errors.consentToDataAggregation}
          label={t('auth.register.consent')}
        />
        <p className="flex items-start gap-2 text-sm text-ink-muted">
          <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-id-700" />
          {t('auth.register.privacy')}
        </p>
        <Button type="submit" icon={UserPlus} loading={loading} className="w-full">
          {t('auth.register.submit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
