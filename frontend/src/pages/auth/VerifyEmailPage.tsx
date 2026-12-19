import { useMutation } from '@apollo/client/react';
import { MailCheck } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { VerifyEmailMutation } from '../../auth/documents';
import { startSession } from '../../auth/session';
import { codeProblem, emailProblem, normalizeDigits } from '../../auth/validation';
import { readError } from '../../lib/errors';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/Field';
import { AuthLayout, AuthLink } from './AuthLayout';
import { ResendCode } from './ResendCode';

/** After registering (or signing in before verifying): enter the 6-digit code from the email. */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const state = useLocation().state as { email?: string; message?: string } | null;
  const knownEmail = state?.email;
  const [email, setEmail] = useState(knownEmail ?? '');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ email?: string; code?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [verify, { loading }] = useMutation(VerifyEmailMutation);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const emailError = emailProblem(email);
    const codeError = codeProblem(code);
    const next = { email: emailError && t(`auth.errors.${emailError}`), code: codeError && t(`auth.errors.${codeError}`) };
    setErrors(next);
    if (next.email) return emailRef.current?.focus();
    if (next.code) return codeRef.current?.focus();
    try {
      const { data } = await verify({ variables: { email: email.trim(), code: normalizeDigits(code) } });
      if (data) startSession(data.verifyEmail);
    } catch (error) {
      const info = readError(error);
      if (info.code === 'INVALID_CODE') {
        setErrors({ code: info.message });
        codeRef.current?.focus();
      } else setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <AuthLayout
      title={t('auth.verify.title')}
      intro={knownEmail ? t('auth.verify.introKnown', { email: knownEmail }) : t('auth.verify.intro')}
      footer={
        <p>
          <AuthLink to="/sign-in">{t('auth.backToSignIn')}</AuthLink>
        </p>
      }
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        {state?.message && !failure && <Alert tone="success" title={t('auth.register.done')} announce />}
        {failure && <Alert tone="critical" title={failure} announce />}
        {!knownEmail && (
          <TextField
            ref={emailRef}
            label={t('auth.fields.email')}
            type="email" dir="ltr"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
          />
        )}
        <TextField
          ref={codeRef}
          label={t('auth.fields.code')}
          hint={import.meta.env.DEV ? `${t('auth.code.hint')} ${t('auth.code.devHint')}` : t('auth.code.hint')}
          inputMode="numeric" dir="ltr"
          autoComplete="one-time-code"
          maxLength={11}
          inputClassName="max-w-[12rem] tabular tracking-[0.2em]"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={errors.code}
        />
        <ResendCode email={email} />
        <Button type="submit" icon={MailCheck} loading={loading} className="w-full">
          {t('auth.verify.submit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
