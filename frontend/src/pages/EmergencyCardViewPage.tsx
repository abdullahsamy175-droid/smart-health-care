import { useQuery } from '@apollo/client/react';
import { IdCard, LoaderCircle, Siren } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { EmergencyInfo } from '../emergency/EmergencyInfo';
import { readError } from '../lib/errors';
import { EmergencyCardScanQuery } from '../patient/emergency';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * What an emergency card's QR code opens, with or without signing in. The code is in the address's
 * #fragment, which browsers never send to a server, so it stays out of server logs and Referer
 * headers; this page reads it and asks the API for the card.
 */
export function EmergencyCardViewPage() {
  const { t } = useTranslation();
  const [token] = useState(() => decodeURIComponent(window.location.hash.slice(1)));
  const valid = TOKEN.test(token);
  const { data, loading, error, refetch } = useQuery(EmergencyCardScanQuery, { variables: { token }, skip: !valid, fetchPolicy: 'no-cache' });

  useEffect(() => {
    document.title = `${t('emergencyView.pageTitle')} · ${t('app.name')}`;
  }, [t]);

  const card = data?.emergencyCard;
  return (
    <div className="flex min-h-dvh flex-col bg-ground">
      <header data-on-bar className="bg-id-900 text-on-bar">
        <div className="mx-auto flex h-14 max-w-2xl items-center px-4">
          <Link to="/" className="flex items-center gap-2 rounded-sm font-semibold tracking-[-0.01em]">
            <IdCard aria-hidden className="size-5 text-on-bar-muted" />
            {t('app.name')}
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-12 pt-6">
        {valid && loading ? (
          <p role="status" className="flex items-center gap-2 text-ink-muted">
            <LoaderCircle aria-hidden className="size-5 animate-spin" />
            {t('emergencyView.loading')}
          </p>
        ) : valid && error ? (
          <Alert
            tone="critical"
            title={readError(error).code === 'NETWORK' ? t('auth.errors.network') : readError(error).message}
            action={
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                {t('common.retry')}
              </Button>
            }
          />
        ) : !card ? (
          <section aria-labelledby="invalid" className="rounded-lg border border-line bg-surface p-5">
            <h1 id="invalid" className="text-2xl font-semibold tracking-[-0.015em] text-ink">
              {t('emergencyView.invalidTitle')}
            </h1>
            <p className="mt-2 text-ink-muted">{t('emergencyView.invalidBody')}</p>
          </section>
        ) : (
          <article aria-labelledby="card-title" className="overflow-hidden rounded-lg border border-critical-200 bg-surface">
            <div className="flex items-start gap-3 border-b border-critical-200 bg-critical-50 px-5 py-4">
              <Siren aria-hidden className="mt-0.5 size-6 shrink-0 text-critical-700" />
              <div>
                <h1 id="card-title" className="text-xl font-semibold text-critical-900">
                  {t('emergencyView.title')}
                </h1>
                <p className="text-critical-900">{t('emergencyView.intro')}</p>
              </div>
            </div>
            <div className="px-5 py-5">
              <EmergencyInfo data={card} />
            </div>
            <p className="border-t border-line px-5 py-3 text-sm text-ink-muted">{t('emergencyView.privacy')}</p>
          </article>
        )}
      </main>
    </div>
  );
}
