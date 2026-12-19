import { ChevronDown, OctagonAlert } from 'lucide-react';
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx';

interface FieldFrameProps {
  label: string;
  hint?: string;
  error?: string;
  /** Fields are required unless marked optional; optional ones say so. */
  optional?: boolean;
  className?: string;
}

const controlClass = cx(
  'h-11 w-full rounded-md border bg-surface px-3 text-base text-ink transition-colors',
  'placeholder:text-ink-faint hover:border-ink-muted',
  'disabled:cursor-not-allowed disabled:bg-ground disabled:text-ink-faint',
  'aria-[invalid=true]:border-critical-700',
);

function useFieldIds(error?: string, hint?: string) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return { id, hintId, errorId, describedBy: [hintId, errorId].filter(Boolean).join(' ') || undefined };
}

function Frame({ id, label, hint, hintId, error, errorId, optional, className, children }: FieldFrameProps & { id: string; hintId?: string; errorId?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[0.9375rem] font-medium text-ink">
        {label}
        {optional && (
          <>
            {' '}
            <span className="ms-1 text-sm font-normal text-ink-faint">{t('common.optional')}</span>
          </>
        )}
      </label>
      {hint && (
        <p id={hintId} className="-mt-0.5 text-sm text-ink-muted">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-critical-700">
          <OctagonAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

export type TextFieldProps = FieldFrameProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'id'>;

export function TextField({ label, hint, error, optional, className, ...input }: TextFieldProps) {
  const ids = useFieldIds(error, hint);
  return (
    <Frame {...ids} label={label} hint={hint} error={error} optional={optional} className={className}>
      <input
        id={ids.id}
        required={!optional}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids.describedBy}
        className={cx(controlClass, error ? 'border-critical-700' : 'border-control-line')}
        {...input}
      />
    </Frame>
  );
}

export type SelectFieldProps = FieldFrameProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className' | 'id'> & { children: ReactNode };

export function SelectField({ label, hint, error, optional, className, children, ...select }: SelectFieldProps) {
  const ids = useFieldIds(error, hint);
  return (
    <Frame {...ids} label={label} hint={hint} error={error} optional={optional} className={className}>
      <div className="relative">
        <select
          id={ids.id}
          required={!optional}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids.describedBy}
          className={cx(controlClass, 'appearance-none pe-10', error ? 'border-critical-700' : 'border-control-line')}
          {...select}
        >
          {children}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
      </div>
    </Frame>
  );
}
