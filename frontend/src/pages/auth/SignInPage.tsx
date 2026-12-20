import { useMutation } from '@apollo/client/react';
import { LogIn } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { LoginMutation } from '../../auth/documents';
import { clearSignOutReason, getSignOutReason, startSession, type SignOutReason } from '../../auth/session';
import { emailProblem } from '../../auth/validation';
import { readError, type AppErrorInfo } from '../../lib/errors';
import { Alert, type Tone } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { PasswordField, TextField } from '../../ui/Field';
import { AuthLayout, AuthLink } from './AuthLayout';
import { DemoAccounts } from './DemoAccounts';

const REASON_TONE: Record<SignOutReason, Tone> = { signed_out: 'success', idle: 'info', expired: 'info', revoked: 'warning', disabled: 'critical' };

export function SignInPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  // Shown once: coming back to this page later shouldn't repeat it.
  const [reason] = useState(getSignOutReason);
  useEffect(clearSignOutReason, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [failure, setFailure] = useState<AppErrorInfo | null>(null);
  const [login, { loading }] = useMutation(LoginMutation);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const emailError = emailProblem(email);
    const next = { email: emailError && t(`auth.errors.${emailError}`), password: password ? undefined : t('auth.errors.passwordMissing') };
    setErrors(next);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    try {
      const { data } = await login({ variables: { email: email.trim(), password } });
      // Signed in: the page redirects to where the person was going (see PublicOnly).
      if (data) startSession(data.login);
    } catch (error) {
      const info = readError(error);
      setFailure(info);
      if (info.code === 'INVALID_CREDENTIALS') {
        setPassword('');
        passwordRef.current?.focus();
      }
    }
  };

  return (
    <AuthLayout
      title={t('auth.signIn.title')}
      intro={t('auth.signIn.intro')}
      footer={
        <>
          <p>
            <Trans i18nKey="auth.signIn.newPatient" components={{ to: <AuthLink to="/register" /> }} />
          </p>
          <p>
            <Trans i18nKey="auth.signIn.newStaff" components={{ to: <AuthLink to="/activate" /> }} />
          </p>
          <DemoAccounts
            onPick={(account) => {
              setEmail(account.email);
              setPassword(account.password);
              setErrors({});
              // The list sits under the form: bring the button back into view, ready for Enter.
              submitRef.current?.focus();
              const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
              submitRef.current?.scrollIntoView?.({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
            }}
          />
        </>
      }
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        {reason && !failure && (
          <Alert tone={REASON_TONE[reason]} title={t(`auth.reasons.${reason}`)} announce />
        )}
        {failure && (
          <Alert
            tone={failure.code === 'EMAIL_NOT_VERIFIED' ? 'warning' : 'critical'}
            title={failure.code === 'NETWORK' ? t('auth.errors.network') : failure.message}
            announce
            action={
              failure.code === 'EMAIL_NOT_VERIFIED' ? (
                <Button size="sm" variant="secondary" onClick={() => navigate('/verify-email', { state: { email: email.trim(), from: (location.state as { from?: string } | null)?.from } })}>
                  {t('auth.signIn.enterCode')}
                </Button>
              ) : undefined
            }
          />
        )}
        <TextField
          ref={emailRef}
          label={t('auth.fields.email')}
          type="email" dir="ltr"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <PasswordField
          ref={passwordRef}
          label={t('auth.fields.password')}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <Button ref={submitRef} type="submit" icon={LogIn} loading={loading} className="w-full">
          {t('auth.signIn.submit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
