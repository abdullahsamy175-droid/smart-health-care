import { useMutation } from '@apollo/client/react';
import { KeyRound } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { ActivateAccountMutation } from '../../auth/documents';
import { startSession } from '../../auth/session';
import { codeProblem, emailProblem, newPasswordProblem, normalizeDigits } from '../../auth/validation';
import { readError } from '../../lib/errors';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { PasswordField, TextField } from '../../ui/Field';
import { AuthLayout, AuthLink } from './AuthLayout';
import { ResendCode } from './ResendCode';

type Errors = { email?: string; code?: string; password?: string };

/** Staff invited by an administrator: confirm the emailed code and choose a password. */
export function ActivatePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [activate, { loading }] = useMutation(ActivateAccountMutation);
  const refs = { email: useRef<HTMLInputElement>(null), code: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null) };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const e = emailProblem(email);
    const c = codeProblem(code);
    const p = newPasswordProblem(password);
    const next: Errors = { email: e && t(`auth.errors.${e}`), code: c && t(`auth.errors.${c}`), password: p && t(`auth.errors.${p}`) };
    setErrors(next);
    const first = (['email', 'code', 'password'] as const).find((k) => next[k]);
    if (first) return refs[first].current?.focus();
    try {
      const { data } = await activate({ variables: { email: email.trim(), code: normalizeDigits(code), password } });
      if (data) startSession(data.activateAccount);
    } catch (error) {
      const info = readError(error);
      if (info.code === 'INVALID_CODE') {
        setErrors({ code: info.message });
        refs.code.current?.focus();
      } else if (info.code === 'BAD_USER_INPUT' && info.field === 'password') {
        setErrors({ password: info.message });
        refs.password.current?.focus();
      } else setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <AuthLayout
      title={t('auth.activate.title')}
      intro={t('auth.activate.intro')}
      footer={
        <p>
          <AuthLink to="/sign-in">{t('auth.backToSignIn')}</AuthLink>
        </p>
      }
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        {failure && <Alert tone="critical" title={failure} announce />}
        <TextField
          ref={refs.email}
          label={t('auth.fields.workEmail')}
          type="email" dir="ltr"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(ev) => setEmail(ev.target.value)}
          error={errors.email}
        />
        <TextField
          ref={refs.code}
          label={t('auth.fields.code')}
          hint={import.meta.env.DEV ? `${t('auth.code.hint')} ${t('auth.code.devHint')}` : t('auth.code.hint')}
          inputMode="numeric" dir="ltr"
          autoComplete="one-time-code"
          maxLength={11}
          inputClassName="max-w-[12rem] tabular tracking-[0.2em]"
          value={code}
          onChange={(ev) => setCode(ev.target.value)}
          error={errors.code}
        />
        <ResendCode email={email} />
        <PasswordField
          ref={refs.password}
          label={t('auth.fields.newPassword')}
          hint={t('auth.passwordHint')}
          autoComplete="new-password"
          value={password}
          onChange={(ev) => setPassword(ev.target.value)}
          error={errors.password}
        />
        <Button type="submit" icon={KeyRound} loading={loading} className="w-full">
          {t('auth.activate.submit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
