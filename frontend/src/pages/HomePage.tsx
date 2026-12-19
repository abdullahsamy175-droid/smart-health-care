import { useQuery } from '@apollo/client/react';
import { useTranslation } from 'react-i18next';
import { graphql } from '../gql';

export const HealthQuery = graphql(`
  query Health {
    health {
      status
      database
    }
  }
`);

export function HomePage() {
  const { t } = useTranslation();
  const { data, loading, error } = useQuery(HealthQuery, { fetchPolicy: 'network-only' });

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-3xl font-semibold text-slate-900">{t('app.name')}</h1>
      <p className="text-lg text-slate-600">{t('app.tagline')}</p>
      <p role="status" className="text-sm text-slate-700">
        {loading
          ? t('status.checking')
          : error || !data
            ? t('status.unreachable')
            : t('status.connected', { database: data.health.database })}
      </p>
    </main>
  );
}
