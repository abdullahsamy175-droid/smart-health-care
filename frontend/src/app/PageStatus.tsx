import { LoaderCircle, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { readError } from '../lib/errors';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

/** While a page's data loads. */
export function PageLoading() {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex items-center gap-2 py-12 text-ink-muted">
      <LoaderCircle aria-hidden className="size-5 animate-spin" />
      {t('common.loading')}
    </div>
  );
}

/** When a page's data couldn't be loaded: what happened, and a way to try again. */
export function PageError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const info = readError(error);
  return (
    <Alert
      tone="critical"
      title={t('common.loadFailed')}
      announce
      action={
        <Button size="sm" variant="secondary" icon={RotateCcw} onClick={onRetry}>
          {t('common.retry')}
        </Button>
      }
    >
      {info.code === 'NETWORK' ? t('auth.errors.network') : info.message}
    </Alert>
  );
}
