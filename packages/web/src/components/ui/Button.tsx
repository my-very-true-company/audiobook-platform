import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/format';

export type ButtonType = 'primary' | 'secondary' | 'ghost' | 'dark';
export type ButtonSize = 'S' | 'M';

const TYPE: Record<ButtonType, string> = {
  primary: 'bg-accent text-inverse hover:bg-accent-hover',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-paper',
  ghost: 'text-ink hover:bg-sunken',
  dark: 'bg-ink text-inverse hover:bg-ink-2',
};

const SIZE: Record<ButtonSize, { box: string; icon: number }> = {
  S: { box: 'px-[14px] py-[7px] gap-2 t-caption-strong', icon: 16 },
  M: { box: 'px-5 py-[11px] gap-2 t-label', icon: 18 },
};

const DISABLED = 'disabled:bg-sunken disabled:text-ink-4 disabled:border-transparent';

export function buttonClass(type: ButtonType = 'primary', size: ButtonSize = 'M', extra?: string) {
  return cn(
    'inline-flex items-center justify-center rounded-[10px] whitespace-nowrap transition-colors',
    TYPE[type],
    SIZE[size].box,
    DISABLED,
    extra,
  );
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonType;
  size?: ButtonSize;
  icon?: LucideIcon;
  href?: string;
  loading?: boolean;
  children?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'M',
  icon: Icon,
  href,
  loading,
  className,
  children,
  type = 'button',
  ...rest
}: Props) {
  const content = (
    <>
      {Icon && (
        <Icon
          size={SIZE[size].icon}
          strokeWidth={2}
          className={loading ? 'animate-pulse' : undefined}
        />
      )}
      {children && <span>{children}</span>}
    </>
  );
  const cls = buttonClass(variant, size, className);
  if (href) {
    return (
      <Link href={href} className={cls}>
        {content}
      </Link>
    );
  }
  return (
    <button type={type} className={cls} disabled={rest.disabled || loading} {...rest}>
      {content}
    </button>
  );
}

export function IconButton({
  icon: Icon,
  variant = 'outline',
  label,
  className,
  ...rest
}: {
  icon: LucideIcon;
  variant?: 'outline' | 'ghost' | 'accent' | 'dark';
  label: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const v = {
    outline: 'bg-surface border border-line text-ink hover:bg-paper',
    ghost: 'text-ink-2 hover:bg-sunken',
    accent: 'bg-accent text-inverse hover:bg-accent-hover',
    dark: 'bg-ink-2 text-inverse',
  }[variant];
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-10 items-center justify-center rounded-[10px] transition-colors',
        v,
        className,
      )}
      {...rest}
    >
      <Icon size={18} strokeWidth={2} />
    </button>
  );
}
