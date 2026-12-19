import { IdCard } from 'lucide-react';
import { useEffect, useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Guilloche } from '../../ui/Guilloche';
import { cx } from '../../ui/cx';

interface AuthLayoutProps {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  /** Links under the card (other ways in). */
  footer?: ReactNode;
  wide?: boolean;
}

/**
 * Sign-in, registration and activation: the card opens with the same security-print band as a
 * patient's identity, under the green bar every signed-in page has.
 */
export function AuthLayout({ title, intro, children, footer, wide }: AuthLayoutProps) {
  const { t } = useTranslation();
  const titleId = useId();

  useEffect(() => {
    document.title = `${title} · ${t('app.name')}`;
  }, [title, t]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header data-on-bar className="bg-id-900 text-on-bar">
        <div className="mx-auto flex h-14 max-w-[90rem] items-center px-4 md:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2 rounded-sm font-semibold tracking-[-0.01em]">
            <IdCard aria-hidden className="size-5 text-on-bar-muted" />
            {t('app.name')}
          </Link>
        </div>
      </header>
      <main className="flex flex-1 justify-center px-4 pb-12 pt-6 sm:pt-12">
        <div className={cx('w-full', wide ? 'max-w-[34rem]' : 'max-w-[28rem]')}>
          <section aria-labelledby={titleId} className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="relative overflow-hidden border-b border-id-200 bg-id-50 px-5 py-5 sm:px-6">
              <Guilloche />
              <div className="relative">
                <h1 id={titleId} className="text-2xl font-semibold tracking-[-0.015em] text-ink">
                  {title}
                </h1>
                {intro && <div className="mt-1 text-[0.9375rem] text-ink-muted">{intro}</div>}
              </div>
            </div>
            <div className="px-5 py-6 sm:px-6">{children}</div>
          </section>
          {footer && <div className="mt-6 flex flex-col gap-2 text-[0.9375rem] text-ink-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

/** A link styled for the footer under the auth card. */
export function AuthLink({ to, children }: { to: string; children?: ReactNode }) {
  return (
    <Link to={to} className="font-medium text-id-800 underline">
      {children}
    </Link>
  );
}
