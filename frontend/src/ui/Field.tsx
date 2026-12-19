import { Check, ChevronDown, Eye, EyeOff, OctagonAlert } from 'lucide-react';
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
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

export type TextFieldProps = FieldFrameProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'id'> & {
    /** Classes for the input itself (className styles the whole field), e.g. a short width for a code. */
    inputClassName?: string;
  };

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField({ label, hint, error, optional, className, inputClassName, ...input }, ref) {
  const ids = useFieldIds(error, hint);
  return (
    <Frame {...ids} label={label} hint={hint} error={error} optional={optional} className={className}>
      <input
        ref={ref}
        id={ids.id}
        required={!optional}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids.describedBy}
        className={cx(controlClass, error ? 'border-critical-700' : 'border-control-line', inputClassName)}
        {...input}
      />
    </Frame>
  );
});

/** A password input with a button to show what was typed (easier on phones than retyping it twice). */
export const PasswordField = forwardRef<HTMLInputElement, Omit<TextFieldProps, 'type'>>(function PasswordField({ label, hint, error, optional, className, inputClassName: _unused, ...input }, ref) {
  const { t } = useTranslation();
  const ids = useFieldIds(error, hint);
  const [visible, setVisible] = useState(false);
  return (
    <Frame {...ids} label={label} hint={hint} error={error} optional={optional} className={className}>
      {/* Passwords read left to right in Arabic too; the eye button stays at the end of the text. */}
      <div className="relative" dir="ltr">
        <input
          ref={ref}
          id={ids.id}
          type={visible ? 'text' : 'password'}
          required={!optional}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids.describedBy}
          autoCapitalize="none"
          spellCheck={false}
          className={cx(controlClass, 'pe-12', error ? 'border-critical-700' : 'border-control-line')}
          {...input}
        />
        <button
          type="button"
          aria-pressed={visible}
          aria-label={t('common.showPassword')}
          title={t('common.showPassword')}
          onClick={() => setVisible((v) => !v)}
          className="absolute end-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-sm text-ink-muted hover:bg-id-50 hover:text-ink"
        >
          {visible ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
        </button>
      </div>
    </Frame>
  );
});

export interface CheckboxFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'id' | 'type'> {
  label: ReactNode;
  error?: string;
  className?: string;
}

/** A checkbox with its label beside it; the whole label is the click target. */
export const CheckboxField = forwardRef<HTMLInputElement, CheckboxFieldProps>(function CheckboxField({ label, error, className, ...input }, ref) {
  const ids = useFieldIds(error);
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={ids.id} className="flex cursor-pointer items-start gap-3 text-[0.9375rem] text-ink">
        <span className="relative mt-0.5 flex size-6 shrink-0 items-center justify-center">
          <input
            ref={ref}
            id={ids.id}
            type="checkbox"
            aria-invalid={error ? true : undefined}
            aria-describedby={ids.describedBy}
            className={cx(
              'peer size-6 cursor-pointer appearance-none rounded-sm border-2 bg-surface transition-colors checked:border-id-700 checked:bg-id-700',
              error ? 'border-critical-700' : 'border-control-line',
            )}
            {...input}
          />
          <Check aria-hidden strokeWidth={3} className="pointer-events-none absolute size-4 text-on-bar opacity-0 peer-checked:opacity-100" />
        </span>
        <span>{label}</span>
      </label>
      {error && (
        <p id={ids.errorId} className="flex items-start gap-1.5 ps-9 text-sm font-medium text-critical-700">
          <OctagonAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
});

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
