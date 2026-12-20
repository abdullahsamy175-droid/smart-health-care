import { Check, ChevronDown, Eye, EyeOff, OctagonAlert } from 'lucide-react';
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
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
    /** A button beside the input (e.g. Find), kept level with it however the hint wraps. */
    action?: ReactNode;
  };

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField({ label, hint, error, optional, className, inputClassName, action, ...input }, ref) {
  const ids = useFieldIds(error, hint);
  const control = (
    <input
      ref={ref}
      id={ids.id}
      required={!optional}
      aria-invalid={error ? true : undefined}
      aria-describedby={ids.describedBy}
      className={cx(controlClass, error ? 'border-critical-700' : 'border-control-line', inputClassName)}
      {...input}
    />
  );
  return (
    <Frame {...ids} label={label} hint={hint} error={error} optional={optional} className={className}>
      {action ? (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">{control}</div>
          {action}
        </div>
      ) : (
        control
      )}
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

export type TextAreaFieldProps = FieldFrameProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className' | 'id'>;

/** Several lines of text: clinical notes, a reason. Grows with what is typed, up to a limit. */
export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaFieldProps>(function TextAreaField({ label, hint, error, optional, className, rows = 3, ...textarea }, ref) {
  const ids = useFieldIds(error, hint);
  return (
    <Frame {...ids} label={label} hint={hint} error={error} optional={optional} className={className}>
      <textarea
        ref={ref}
        id={ids.id}
        rows={rows}
        required={!optional}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids.describedBy}
        className={cx(controlClass, 'h-auto min-h-[5.5rem] py-2.5 [field-sizing:content] max-h-72', error ? 'border-critical-700' : 'border-control-line')}
        {...textarea}
      />
    </Frame>
  );
});

export type FileFieldProps = FieldFrameProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'id' | 'type'>;

/** Choosing a file to upload: the browser's own picker, styled to match the other fields. */
export const FileField = forwardRef<HTMLInputElement, FileFieldProps>(function FileField({ label, hint, error, optional, className, ...input }, ref) {
  const ids = useFieldIds(error, hint);
  return (
    <Frame {...ids} label={label} hint={hint} error={error} optional={optional} className={className}>
      <input
        ref={ref}
        id={ids.id}
        type="file"
        required={!optional}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids.describedBy}
        className={cx(
          'w-full cursor-pointer rounded-md border bg-surface pe-3 text-base text-ink transition-colors hover:border-ink-muted',
          'file:me-3 file:h-11 file:cursor-pointer file:border-0 file:border-e file:border-control-line file:bg-ground file:px-4 file:text-[0.9375rem] file:font-medium file:text-ink',
          error ? 'border-critical-700' : 'border-control-line',
        )}
        {...input}
      />
    </Frame>
  );
});
