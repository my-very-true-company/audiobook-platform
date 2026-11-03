'use client';

import { Check, ChevronDown, Search, Star, ThumbsUp, type LucideIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { cn, dec, num } from '@/utils/format';

export function Chip({
  label,
  count,
  active,
  onClick,
  icon: Icon,
}: {
  label: string;
  count?: number;
  active?: boolean;
  onClick?: () => void;
  icon?: LucideIcon;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-full px-4 py-2 t-label whitespace-nowrap transition-colors',
        active
          ? 'bg-ink text-inverse'
          : 'border border-line bg-surface text-ink-2 hover:border-line-strong',
      )}
    >
      {Icon && <Icon size={16} />}
      <span className={active ? 'font-semibold' : undefined}>{label}</span>
      {count !== undefined && (
        <span className={active ? 'text-inverse/70' : 'text-ink-3'}>{num(count)}</span>
      )}
    </button>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { key: T; label: string }[];
  value: T;
  onChange: (k: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('flex gap-8 border-b border-line', className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={t.key === value}
          type="button"
          onClick={() => onChange(t.key)}
          className={cn(
            '-mb-px border-b-2 pb-3 whitespace-nowrap transition-colors',
            t.key === value
              ? 'border-accent t-body-strong text-ink'
              : 'border-transparent t-body text-ink-3 hover:text-ink-2',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({
  className,
  large,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { large?: boolean }) {
  return (
    <label
      className={cn(
        'flex items-center gap-2.5 rounded-[10px] bg-sunken px-3.5 py-2.5 ring-accent focus-within:bg-surface focus-within:ring-1',
        large && 'py-3.5',
        className,
      )}
    >
      <Search size={18} className="shrink-0 text-ink-3" />
      <input
        className="w-full bg-transparent t-body text-ink outline-none placeholder:text-ink-3"
        {...rest}
      />
    </label>
  );
}

export function Field({
  label,
  help,
  error,
  children,
  className,
}: {
  label?: string;
  help?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('flex flex-col gap-2', className)}>
      {label && <span className="t-body-strong text-ink">{label}</span>}
      {children}
      {error ? (
        <span className="t-caption text-unavailable">{error}</span>
      ) : help ? (
        <span className="t-caption text-ink-3">{help}</span>
      ) : null}
    </label>
  );
}

export function TextInput({
  className,
  invalid,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      className={cn(
        'rounded-[10px] border bg-surface px-4 py-3 t-body text-ink outline-none placeholder:text-ink-4 focus:border-accent',
        invalid ? 'border-unavailable' : 'border-line-strong',
        className,
      )}
      {...rest}
    />
  );
}

export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'min-h-28 resize-y rounded-[10px] border border-line-strong bg-surface px-4 py-3 t-body text-ink outline-none placeholder:text-ink-4 focus:border-accent',
        className,
      )}
      {...rest}
    />
  );
}

export type SelectOption = { key: string; label: string };

/** Compact select with dropdown — single or multi. */
export function SelectBox({
  label,
  options,
  value,
  values,
  onChange,
  onChangeMulti,
  placeholder = 'همه',
  className,
}: {
  label?: string;
  options: SelectOption[];
  /** single-select value */
  value?: string;
  /** multi-select values */
  values?: string[];
  onChange?: (key: string) => void;
  onChangeMulti?: (keys: string[]) => void;
  placeholder?: string;
  className?: string;
}) {
  const multi = !!onChangeMulti;
  const selected = multi ? (values ?? []) : value ? [value] : [];
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const summary = (() => {
    if (selected.length === 0) return placeholder;
    if (selected.length === 1) {
      return options.find((o) => o.key === selected[0])?.label ?? selected[0];
    }
    return `${selected.length} مورد`;
  })();

  const toggle = (key: string) => {
    if (multi) {
      const next = selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key];
      onChangeMulti?.(next);
      return;
    }
    onChange?.(key);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className={cn('relative flex flex-col gap-1.5', className)}>
      {label && <span className="t-caption-strong text-ink-3">{label}</span>}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-[10px] border bg-surface px-3 py-2.5 text-start t-body outline-none transition-colors',
          open ? 'border-accent' : 'border-line-strong hover:border-ink-4',
          selected.length ? 'text-ink' : 'text-ink-3',
        )}
      >
        <span className="min-w-0 truncate">{summary}</span>
        <ChevronDown
          size={16}
          className={cn('shrink-0 text-ink-3 transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-multiselectable={multi || undefined}
          className="absolute inset-x-0 top-[calc(100%+4px)] z-40 max-h-56 overflow-y-auto rounded-[12px] border border-line bg-surface py-1.5 shadow-[0_12px_32px_-16px_rgba(28,26,23,0.35)]"
        >
          {options.map((o) => {
            const on = selected.includes(o.key);
            return (
              <li key={o.key} role="option" aria-selected={on}>
                <button
                  type="button"
                  onClick={() => toggle(o.key)}
                  className={cn(
                    'flex w-full items-center gap-2.5 px-3 py-2 text-start t-body transition-colors hover:bg-paper',
                    on ? 'text-ink' : 'text-ink-2',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded border',
                      multi ? 'rounded-[4px]' : 'rounded-full',
                      on ? 'border-ink bg-ink text-inverse' : 'border-line-strong bg-surface',
                    )}
                  >
                    {on && (multi ? <Check size={10} strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-inverse" />)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function Rating({
  value,
  count,
  className,
  size = 14,
}: {
  value: number;
  count?: number;
  className?: string;
  size?: number;
}) {
  if (!value) return <span className={cn('t-caption text-ink-3', className)}>—</span>;
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <Star size={size} className="fill-selection text-selection" />
      <span className="t-caption-strong text-ink">{dec(value)}</span>
      {count !== undefined && <span className="t-caption text-ink-3">({num(count)})</span>}
    </span>
  );
}

export function SupportButton({
  count,
  supported,
  onClick,
  disabled,
  label = 'حمایت',
}: {
  count: number;
  supported?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 transition-colors disabled:opacity-60',
        supported
          ? 'border-accent bg-accent-tint text-accent'
          : 'border-line-strong bg-surface text-ink hover:bg-paper',
      )}
    >
      <ThumbsUp size={16} className={supported ? 'fill-accent/20' : undefined} />
      <span className="t-caption-strong">{supported ? 'حمایت کردید' : label}</span>
      <span className={cn('t-caption', supported ? 'text-accent' : 'text-ink-3')}>
        {num(count)}
      </span>
    </button>
  );
}

/** Section title + subtitle with an optional action on the opposite side. */
export function SectionHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-end justify-between gap-4', className)}>
      <div className="flex flex-col gap-1">
        <h2 className="t-h2 text-ink">{title}</h2>
        {subtitle && <p className="t-body text-ink-3">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-[14px] border border-line bg-surface', className)}>{children}</div>
  );
}
