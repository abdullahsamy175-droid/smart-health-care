import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cx } from '../ui/cx';

/** A page that doesn't exist. `embedded` when shown inside the app shell (which has the <main>). */
export function NotFoundPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  useEffect(() => {
    document.title = `${t('notFound.title')} · ${t('app.name')}`;
  }, [t]);
  const Wrapper = embedded ? 'div' : 'main';
  return (
    <Wrapper className={cx('flex flex-col gap-4', embedded ? 'py-6' : 'mx-auto min-h-dvh max-w-2xl justify-center px-6')}>
      <h1 className="text-2xl font-semibold text-ink">{t('notFound.title')}</h1>
      <Link to="/" className="font-medium text-id-800 underline underline-offset-4">
        {t('notFound.back')}
      </Link>
    </Wrapper>
  );
}
