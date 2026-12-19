import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { NAVIGATION, type Role } from '../app/navigation';
import { useAuth } from '../auth/AuthProvider';
import { Alert } from '../ui/Alert';

/** The step of the plan (docs/PROGRESS.md) that builds each role's screens. */
const STEP: Record<Role, string> = { patient: '3.3', doctor: '3.4', pharmacist: '3.5', hospital_staff: '3.6', admin: '3.7' };

/** Stands in for a dashboard section until its step is built: says where you are and what comes. */
export function SectionPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user) return null;

  const items = NAVIGATION[user.role];
  const item = items.find((i) => (i.end ? pathname === i.to : pathname.startsWith(i.to))) ?? items[0]!;
  const isHome = item === items[0];
  const title = t(item.label);
  const step = item.to === '/notifications' ? '3.3' : STEP[user.role];

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <DocumentTitle title={title} />
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.015em]">{isHome ? t('home.welcome', { name: user.fullName }) : title}</h1>
        {isHome && <p className="mt-1 text-ink-muted">{t('home.signedInAs', { role: t(`roles.${user.role}`) })}</p>}
      </div>
      <Alert tone="info" title={t('home.comingTitle', { section: title })}>
        {t('home.comingBody', { step })}
      </Alert>
    </div>
  );
}

function DocumentTitle({ title }: { title: string }) {
  const { t } = useTranslation();
  useEffect(() => {
    document.title = `${title} · ${t('app.name')}`;
  }, [title, t]);
  return null;
}
