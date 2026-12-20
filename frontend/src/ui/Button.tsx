import { LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, Ref } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-id-700 text-on-bar hover:bg-id-800 active:bg-id-900',
  secondary: 'bg-surface text-ink border border-control-line hover:bg-id-50 active:bg-id-100',
  ghost: 'text-id-800 hover:bg-id-50 active:bg-id-100',
  danger: 'bg-critical-700 text-on-bar hover:bg-critical-900',
};

const sizes = {
  md: 'h-10 px-4 text-[0.9375rem] gap-2',
  sm: 'h-8 px-3 text-sm gap-1.5',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: keyof typeof sizes;
  /** Shows a spinner, keeps the label, and blocks further clicks. */
  loading?: boolean;
  icon?: LucideIcon;
  ref?: Ref<HTMLButtonElement>;
}

const base = cx(
  'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors',
  'disabled:cursor-not-allowed disabled:opacity-55',
);

/** A link that looks like a button: for moving to another page ("Open record"), not for actions. */
export function ButtonLink({ variant = 'primary', size = 'md', icon: Icon, className, children, ...rest }: LinkProps & { variant?: ButtonVariant; size?: keyof typeof sizes; icon?: LucideIcon }) {
  return (
    <Link className={cx(base, variants[variant], sizes[size], className)} {...rest}>
      {Icon && <Icon aria-hidden className="size-4" />}
      {children}
    </Link>
  );
}

export function Button({ variant = 'primary', size = 'md', loading = false, icon: Icon, className, children, disabled, type = 'button', ref, ...rest }: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        base,
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : Icon ? <Icon aria-hidden className="size-4" /> : null}
      {children}
    </button>
  );
}
