import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold text-slate-900">{t('notFound.title')}</h1>
      <Link to="/" className="text-blue-700 underline underline-offset-4">
        {t('notFound.back')}
      </Link>
    </main>
  );
}
