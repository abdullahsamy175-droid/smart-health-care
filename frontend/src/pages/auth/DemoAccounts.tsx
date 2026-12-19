import { useTranslation } from 'react-i18next';
import type { Role } from '../../app/navigation';

export interface DemoAccount {
  role: Role;
  name: string;
  email: string;
  password: string;
}

/*
 * The synthetic accounts `npm run db:seed` creates (backend/src/seed/demo.ts). Development builds
 * only: in a production build this list is empty and the code is removed.
 */
const ACCOUNTS: DemoAccount[] = import.meta.env.DEV
  ? [
      { role: 'patient', name: 'Sara Ali', email: 'sara.ali@demo.test', password: 'Demo-Health-2026' },
      { role: 'doctor', name: 'Dr Karim Fathy', email: 'dr.karim@demo.test', password: 'Demo-Health-2026' },
      { role: 'pharmacist', name: 'Omar Farouk', email: 'omar.pharm@demo.test', password: 'Demo-Health-2026' },
      { role: 'hospital_staff', name: 'Mona Records', email: 'mona.records@demo.test', password: 'Demo-Health-2026' },
      { role: 'admin', name: 'Hana Mostafa', email: 'admin@demo.test', password: 'Demo-Health-2026' },
    ]
  : [];

/** Fills the sign-in form with a demo account (it does not sign in by itself). */
export function DemoAccounts({ onPick }: { onPick: (account: DemoAccount) => void }) {
  const { t } = useTranslation();
  if (ACCOUNTS.length === 0) return null;
  return (
    <details className="mt-4 rounded-md border border-dashed border-line-strong bg-surface px-4 py-3">
      <summary className="cursor-pointer font-medium text-ink">{t('auth.demo.title')}</summary>
      <p className="mt-2 text-sm">{t('auth.demo.body')}</p>
      <ul className="mt-3 flex flex-col gap-1">
        {ACCOUNTS.map((account) => (
          <li key={account.email}>
            <button type="button" onClick={() => onPick(account)} className="flex w-full flex-wrap items-baseline justify-between gap-x-3 rounded-sm px-2 py-1.5 text-start hover:bg-id-50">
              <span className="font-medium text-ink">{account.name}</span>
              <span className="text-sm text-ink-muted">{t(`roles.${account.role}`)}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
