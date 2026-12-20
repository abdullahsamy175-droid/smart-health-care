import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

/**
 * The top bar's National ID search. It opens the Patients page with the ID in the navigation
 * state, never in the address, so the ID doesn't end up in the browser history or server logs.
 */
export function PatientSearch({ to }: { to: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    navigate(to, { state: { nationalId: value.trim() } });
    setValue('');
  };
  return (
    <form role="search" onSubmit={submit} className="flex w-full items-center rounded-md border border-control-line bg-surface focus-within:ring-2 focus-within:ring-focus">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        maxLength={20}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={t('shell.searchLabel')}
        placeholder={t('nid.label')}
        className="tabular h-10 min-w-0 flex-1 rounded-s-md bg-transparent px-3 text-start text-ink outline-none placeholder:text-ink-faint"
      />
      <button type="submit" aria-label={t('shell.search')} title={t('shell.search')} className="flex size-10 shrink-0 items-center justify-center rounded-e-md text-ink-muted hover:bg-id-50 hover:text-ink">
        <Search aria-hidden className="size-5" />
      </button>
    </form>
  );
}
