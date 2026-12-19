import { Lock } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx';

export interface TabItem {
  id: string;
  label: string;
  /** The patient hasn't shared this section: still selectable, its panel explains why it's empty. */
  locked?: boolean;
  panel: ReactNode;
}

export interface TabsProps {
  label: string;
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
}

/** WAI-ARIA tabs with automatic activation. Arrow keys follow reading direction, so they flip in Arabic. */
export function Tabs({ label, items, value, onChange }: TabsProps) {
  const { t } = useTranslation();
  const base = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState<string | undefined>();

  // On narrow screens the tabs scroll sideways; fade whichever edge has more tabs past it,
  // so a cut-off label reads as "more this way", not as a mistake.
  const measure = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft);
    const before = pos > 1;
    const after = max - pos > 1;
    const toEnd = getComputedStyle(el).direction === 'rtl' ? 'to left' : 'to right';
    setFade(before || after ? `linear-gradient(${toEnd}, ${before ? 'transparent, black 2.5rem' : 'black'}, ${after ? 'black calc(100% - 2.5rem), transparent' : 'black'})` : undefined);
  }, []);
  useEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined' || !listRef.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(listRef.current);
    return () => observer.disconnect();
  }, [measure]);

  const onKeyDown = (e: KeyboardEvent) => {
    const index = items.findIndex((i) => i.id === value);
    const rtl = (listRef.current?.closest('[dir]')?.getAttribute('dir') ?? document.documentElement.dir) === 'rtl';
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    let next: number | undefined;
    if (step) next = (index + step + items.length) % items.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = items.length - 1;
    if (next === undefined) return;
    e.preventDefault();
    onChange(items[next]!.id);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        onScroll={measure}
        style={fade ? { maskImage: fade } : undefined}
        className="flex gap-1 overflow-x-auto [scrollbar-width:none] shadow-[inset_0_-1px_0_var(--color-line)]"
      >
        {items.map((item) => {
          const selected = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`${base}-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${item.id}`}
              aria-label={item.locked ? `${item.label} (${t('tabs.notShared')})` : undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(item.id)}
              className={cx(
                'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-[0.9375rem] transition-colors',
                selected ? 'border-id-700 font-semibold text-id-800' : 'border-transparent text-ink-muted hover:border-line-strong hover:text-ink',
              )}
            >
              {item.locked && <Lock aria-hidden className="size-3.5" />}
              {item.label}
            </button>
          );
        })}
      </div>
      {items.map((item) => (
        <div key={item.id} role="tabpanel" id={`${base}-panel-${item.id}`} aria-labelledby={`${base}-tab-${item.id}`} hidden={item.id !== value} tabIndex={0} className="pt-5">
          {item.id === value && item.panel}
        </div>
      ))}
    </div>
  );
}
