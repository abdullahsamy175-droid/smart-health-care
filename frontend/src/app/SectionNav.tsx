import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import type { en } from '../i18n/en';
import { cx } from '../ui/cx';

interface SectionPage {
  to: string;
  label: `nav.${keyof typeof en.nav}`;
}

/**
 * The pages of one section (such as Sharing: who it's shared with, the emergency card, who
 * viewed it), as a row of links above the page heading. Links, not tabs: each is its own page
 * with its own address, so the browser's back button and bookmarks work.
 */
export function SectionNav({ label, pages }: { label: string; pages: readonly SectionPage[] }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={label} className="-mb-2 overflow-x-auto print:hidden">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {pages.map((p) => (
          <li key={p.to} className="flex">
            <NavLink
              to={p.to}
              end
              className={({ isActive }) =>
                cx(
                  'relative flex min-h-11 items-center px-3 text-[0.9375rem] transition-colors',
                  isActive
                    ? 'font-semibold text-id-800 after:absolute after:inset-x-2 after:bottom-[-1px] after:h-[3px] after:rounded-t-sm after:bg-id-700'
                    : 'text-ink-muted hover:bg-id-50 hover:text-ink',
                )
              }
            >
              {t(p.label)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
