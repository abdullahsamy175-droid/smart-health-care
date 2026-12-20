import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Show the title only to screen readers (when something else, such as the identity band, names the page). */
  titleHidden?: boolean;
}

/** The page's h1, its browser-tab title, and the page's main actions. */
export function PageHeader({ title, description, actions, titleHidden }: PageHeaderProps) {
  const { t } = useTranslation();
  useEffect(() => {
    document.title = `${title} · ${t('app.name')}`;
  }, [title, t]);
  if (titleHidden) return <h1 className="sr-only">{title}</h1>;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-[-0.015em] text-ink">{title}</h1>
        {description && <div className="mt-1 text-ink-muted">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
