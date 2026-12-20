import { Bell, ChevronDown, IdCard, LogOut, Search, UserRound, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation, type NavLinkProps } from 'react-router';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { NAVIGATION, type Role } from './navigation';

export interface ShellUser {
  fullName: string;
  email: string;
  role: Role;
}

export interface AppShellProps {
  user: ShellUser;
  onSignOut: () => void;
  /** The National ID search: in the top bar on wide screens, behind a search button below 1280px. */
  search?: ReactNode;
  /** Shown on the bell; nothing when 0 or unknown. */
  unreadCount?: number;
  children: ReactNode;
}

/**
 * The frame every dashboard shares. Wide screens: navigation in the green top bar.
 * Phones and tablets: the same items in a bottom bar within thumb reach.
 */
export function AppShell({ user, onSignOut, search, unreadCount = 0, children }: AppShellProps) {
  const { t } = useTranslation();
  const items = NAVIGATION[user.role];
  const [searchOpen, setSearchOpen] = useState(false);
  const searchPanelId = useId();
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (searchOpen) searchPanel.current?.querySelector<HTMLElement>('input, button, [tabindex]')?.focus();
  }, [searchOpen]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded-md bg-surface px-4 py-2 font-medium text-id-800 focus:not-sr-only focus:fixed focus:start-3 focus:top-3">
        {t('shell.skipToContent')}
      </a>

      <header data-on-bar className="sticky top-0 z-30 print:hidden bg-id-900 text-on-bar">
        <div className="mx-auto flex h-14 max-w-[90rem] items-center gap-6 px-4 md:px-6 lg:px-8">
          <Link to={items[0]!.to} className="flex shrink-0 items-center gap-2 rounded-sm font-semibold tracking-[-0.01em]">
            <IdCard aria-hidden className="size-5 text-on-bar-muted" />
            {t('app.name')}
          </Link>

          <nav aria-label={t('shell.mainNavigation')} className="hidden h-full lg:block">
            <ul className="flex h-full items-stretch gap-1">
              {items.map(({ to, label, icon: Icon, end, also }) => (
                <li key={to} className="flex">
                  <ShellLink
                    to={to}
                    end={end}
                    also={also}
                    className={({ isActive }) =>
                      cx(
                        'relative flex items-center gap-2 whitespace-nowrap px-3 text-[0.9375rem] transition-colors',
                        isActive ? 'font-semibold text-on-bar after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t-sm after:bg-on-bar' : 'text-on-bar-muted hover:bg-id-800 hover:text-on-bar',
                      )
                    }
                  >
                    <Icon aria-hidden className="size-4" />
                    {t(label)}
                  </ShellLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="ms-auto flex min-w-0 flex-1 items-center justify-end gap-3">
            {search && (
              <>
                <div className="hidden w-[min(22rem,100%)] min-w-[12rem] xl:block">{search}</div>
                <button
                  ref={searchButton}
                  type="button"
                  aria-expanded={searchOpen}
                  aria-controls={searchPanelId}
                  aria-label={t('shell.search')}
                  title={t('shell.search')}
                  onClick={() => setSearchOpen((o) => !o)}
                  className="flex size-9 items-center justify-center rounded-md text-on-bar-muted transition-colors hover:bg-id-800 hover:text-on-bar aria-expanded:bg-id-800 aria-expanded:text-on-bar xl:hidden"
                >
                  {searchOpen ? <X aria-hidden className="size-5" /> : <Search aria-hidden className="size-5" />}
                </button>
              </>
            )}
            <NavLink
              to="/notifications"
              aria-label={unreadCount > 0 ? `${t('nav.notifications')}: ${t('notifications.unreadCount', { count: unreadCount })}` : t('nav.notifications')}
              title={t('nav.notifications')}
              className={({ isActive }) =>
                cx('relative flex size-9 items-center justify-center rounded-md transition-colors hover:bg-id-800 hover:text-on-bar', isActive ? 'bg-id-800 text-on-bar' : 'text-on-bar-muted')
              }
            >
              <Bell aria-hidden className="size-5" />
              {unreadCount > 0 && (
                <span aria-hidden className="tabular absolute -end-0.5 -top-0.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-warning-50 px-1 text-[0.6875rem] font-semibold leading-none text-warning-900 ring-2 ring-id-900">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
            <UserMenu user={user} onSignOut={onSignOut} />
          </div>
        </div>
        {search && searchOpen && (
          <div
            ref={searchPanel}
            id={searchPanelId}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              setSearchOpen(false);
              searchButton.current?.focus();
            }}
            className="border-t border-id-800 px-4 py-3 md:px-6 xl:hidden"
          >
            <div className="mx-auto max-w-xl">{search}</div>
          </div>
        )}
      </header>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[90rem] flex-1 px-4 pb-28 pt-6 outline-none md:px-6 lg:px-8 lg:pb-12">
        {children}
      </main>

      <nav aria-label={t('shell.mainNavigation')} className="fixed inset-x-0 bottom-0 z-30 print:hidden border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="mx-auto flex max-w-xl">
          {items.map(({ to, label, icon: Icon, end, also }) => (
            <li key={to} className="min-w-0 flex-1">
              <ShellLink
                to={to}
                end={end}
                also={also}
                className={({ isActive }) =>
                  cx(
                    'relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-[0.75rem] leading-tight',
                    isActive ? 'font-semibold text-id-800 before:absolute before:inset-x-4 before:top-0 before:h-[3px] before:rounded-b-sm before:bg-id-700' : 'text-ink-muted',
                  )
                }
              >
                <Icon aria-hidden className="size-5" />
                {t(label)}
              </ShellLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/**
 * A section's link. On one of the section's other pages (`also`) it is marked as the current
 * section (aria-current="true"), not as the current page.
 */
function ShellLink({ to, end, also, className, children }: { to: string; end?: boolean; also?: string[]; className: (s: { isActive: boolean }) => string; children: ReactNode }) {
  const { pathname } = useLocation();
  const inSection = also?.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (inSection)
    return (
      <Link to={to} aria-current="true" className={className({ isActive: true })}>
        {children}
      </Link>
    );
  return (
    <NavLink to={to} end={end} className={className as NavLinkProps['className']}>
      {children}
    </NavLink>
  );
}

function UserMenu({ user, onSignOut }: { user: ShellUser; onSignOut: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative" onBlur={(e) => !root.current?.contains(e.relatedTarget as Node) && setOpen(false)}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 items-center gap-2 rounded-md px-2 text-on-bar-muted transition-colors hover:bg-id-800 hover:text-on-bar aria-expanded:bg-id-800 aria-expanded:text-on-bar"
      >
        <UserRound aria-hidden className="size-5 shrink-0" />
        {/* Who is acting, always in view where there is room: access to records is audited. Where
            there isn't, it stays for screen readers, so the button's name is always its visible text
            (WCAG 2.5.3) plus what it opens. */}
        <span className="sr-only min-w-0 flex-col items-start text-start leading-tight sm:not-sr-only sm:flex lg:sr-only xl:not-sr-only xl:flex">
          <span className="max-w-48 truncate text-[0.875rem] font-medium text-on-bar">{user.fullName}</span>{' '}
          <span className="max-w-48 truncate text-[0.75rem]">{t(`roles.${user.role}`)}</span>
        </span>
        <span className="sr-only">{t('shell.accountMenu')}</span>
        <ChevronDown aria-hidden className="size-4" />
      </button>
      {open && (
        <div id={panelId} className="absolute end-0 top-full mt-2 w-72 animate-enter rounded-lg border border-line bg-surface p-4 text-ink shadow-overlay">
          <p className="text-[0.8125rem] text-ink-muted">{t('shell.signedInAs')}</p>
          <p className="mt-0.5 truncate font-semibold">{user.fullName}</p>
          <p className="truncate text-[0.9375rem] text-ink-muted">
            {t(`roles.${user.role}`)} · {user.email}
          </p>
          <Button variant="secondary" icon={LogOut} className="mt-4 w-full" onClick={onSignOut}>
            {t('shell.signOut')}
          </Button>
        </div>
      )}
    </div>
  );
}
