import { useMutation } from '@apollo/client/react';
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ResendCodeMutation } from '../../auth/documents';
import { emailProblem } from '../../auth/validation';
import { readError } from '../../lib/errors';
import { Button } from '../../ui/Button';

/** "Send a new code", with the outcome announced. */
export function ResendCode({ email }: { email: string }) {
  const { t } = useTranslation();
  const [resend, { loading }] = useMutation(ResendCodeMutation);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async () => {
    const problem = emailProblem(email);
    if (problem) return setOutcome({ ok: false, text: t(`auth.errors.${problem}`) });
    try {
      await resend({ variables: { email: email.trim() } });
      setOutcome({ ok: true, text: t('auth.code.resent', { email: email.trim() }) });
    } catch (error) {
      const info = readError(error);
      setOutcome({ ok: false, text: info.code === 'NETWORK' ? t('auth.errors.network') : info.message });
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <Button variant="ghost" size="sm" icon={RotateCcw} loading={loading} onClick={() => void send()} className="-ms-3">
        {t('auth.code.resend')}
      </Button>
      <p role="status" className={outcome?.ok === false ? 'text-sm font-medium text-critical-700' : 'text-sm text-ink-muted'}>
        {outcome?.text}
      </p>
    </div>
  );
}
