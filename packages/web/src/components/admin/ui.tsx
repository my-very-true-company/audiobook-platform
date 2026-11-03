'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useAuth } from '@/providers/AuthProvider';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/states/States';
import { Shield } from 'lucide-react';
import { cn } from '@/utils/format';

export function AdminPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="t-h1 text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl t-body text-ink-3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function AdminSection({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('flex flex-col gap-3', className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {title && <h2 className="t-h3 text-ink">{title}</h2>}
            {description && <p className="mt-0.5 t-caption text-ink-3">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function AdminCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl border border-line bg-surface', className)}>{children}</div>;
}

export function StatusBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad';
}) {
  const styles = {
    neutral: 'bg-sunken text-ink-2',
    accent: 'bg-accent/10 text-accent',
    good: 'bg-published-soft/30 text-ink',
    warn: 'bg-amber-100 text-amber-900',
    bad: 'bg-unavailable/15 text-unavailable',
  } as const;
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 t-caption-strong', styles[tone])}>
      {label}
    </span>
  );
}

export function FilterRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-full px-3 py-1.5 t-caption-strong transition-colors',
        active ? 'bg-ink text-inverse' : 'border border-line bg-surface text-ink-2 hover:border-line-strong',
      )}
    >
      {label}
    </button>
  );
}

/**
 * Card-row admin table — no borders, spaced rows, centered header + cells.
 * Row gap comes from border-spacing (see .admin-table in globals.css).
 */
export function AdminTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'admin-table relative w-full overflow-x-auto',
        // header band (continuous strip, rounded ends only)
        '[&_thead_th]:bg-sunken [&_thead_th]:px-4 [&_thead_th]:py-2.5',
        '[&_thead_th]:align-middle [&_thead_th]:whitespace-nowrap [&_thead_th]:t-caption-strong [&_thead_th]:text-ink-2',
        '[&_thead_th:first-child]:rounded-s-xl [&_thead_th:last-child]:rounded-e-xl',
        // body rows
        '[&_tbody_td]:bg-surface [&_tbody_td]:px-4 [&_tbody_td]:py-3.5',
        '[&_tbody_td]:align-middle [&_tbody_td]:text-ink [&_tbody_td]:transition-colors',
        '[&_tbody_td:first-child]:rounded-s-xl [&_tbody_td:last-child]:rounded-e-xl',
        '[&_tbody_tr:hover_td]:bg-sunken',
        '[&_tbody_td_.inline-flex]:justify-center',
        '[&_tbody_td_a.flex]:justify-center',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function AdminTableHead({
  cols,
  actionClassName = 'w-36',
}: {
  cols: string[];
  /** Width class for the trailing empty actions column */
  actionClassName?: string;
}) {
  return (
    <thead>
      <tr>
        {cols.map((c, i) => {
          const isAction = !c && i === cols.length - 1;
          return (
            <th
              key={`${i}-${c || 'actions'}`}
              className={cn('text-center', i === 0 && 'w-[22%]', isAction && actionClassName)}
            >
              {c || '\u00a0'}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

export function KeyValue({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.label} className="rounded-[12px] border border-line bg-paper/50 px-4 py-3">
          <dt className="t-caption text-ink-3">{it.label}</dt>
          <dd className="mt-1 t-body-strong text-ink">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RequirePerm({
  permission,
  anyOf,
  children,
  fallback,
}: {
  permission?: string;
  anyOf?: string[];
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { can } = useAuth();
  const ok = permission ? can(permission) : (anyOf ?? []).some((p) => can(p));
  if (!ok) {
    return (
      fallback ?? (
        <EmptyState
          icon={Shield}
          title="دسترسی ندارید"
          text="برای مشاهدهٔ این بخش نقش یا مجوز مناسب لازم است."
          action={{ label: 'بازگشت به داشبورد', href: '/admin' }}
        />
      )
    );
  }
  return <>{children}</>;
}

export function ConfirmButton({
  label,
  confirm,
  description,
  confirmLabel = 'تأیید',
  onConfirm,
  variant = 'secondary',
  loading,
  disabled,
  icon,
}: {
  label: string;
  /** Question shown in the confirmation modal */
  confirm: string;
  description?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'dark';
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof Button>['icon'];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={variant}
        size="S"
        icon={icon}
        loading={loading}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={confirm}
        description={description}
        confirmLabel={confirmLabel}
        tone={variant === 'dark' ? 'danger' : 'default'}
        loading={loading}
        onConfirm={() => {
          onConfirm();
          setOpen(false);
        }}
      />
    </>
  );
}

export function BackLink({ href = '/admin', label = 'بازگشت' }: { href?: string; label?: string }) {
  return (
    <Link href={href} className="t-caption-strong text-accent hover:underline">
      ← {label}
    </Link>
  );
}

export function EmptyCard({ title, text }: { title: string; text?: string }) {
  return (
    <AdminCard className="p-8 text-center">
      <p className="t-h4 text-ink">{title}</p>
      {text && <p className="mt-1 t-body text-ink-3">{text}</p>}
    </AdminCard>
  );
}

export function faDate(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('fa-IR');
}
