'use client';

import { Loader2, RefreshCw, TriangleAlert, WifiOff, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/utils/format';

/**
 * Figma: Desktop / 18 — empty, loading and error states that show the next
 * step instead of "no data".
 */
export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  action?: { label: string; icon?: LucideIcon; href?: string; onClick?: () => void };
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 rounded-[14px] border border-dashed border-line-strong px-8 py-10 text-center', className)}>
      <span className="flex size-12 items-center justify-center rounded-full bg-sunken text-ink-2">
        <Icon size={22} />
      </span>
      <span className="t-h4 text-ink">{title}</span>
      {text && <p className="max-w-[360px] t-body text-ink-3">{text}</p>}
      {action && (
        <Button size="S" icon={action.icon} href={action.href} onClick={action.onClick} className="mt-2">
          {action.label}
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <span className={cn('block animate-pulse rounded-md bg-sunken', className)} />;
}

export function HomeSkeleton() {
  return (
    <div className="page flex flex-col gap-10 py-16">
      <div className="flex gap-16">
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-28 w-full max-w-[560px]" />
          <Skeleton className="h-20 w-full max-w-[560px]" />
        </div>
        <Skeleton className="hidden h-[520px] w-[520px] rounded-3xl lg:block" />
      </div>
      <CoverRowSkeleton />
    </div>
  );
}

export function CoverRowSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="flex gap-5 overflow-hidden">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex w-[132px] shrink-0 flex-col gap-2">
          <Skeleton className="h-[198px] w-[132px]" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line rounded-[14px] border border-line bg-surface">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 p-4">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-3 w-56" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="size-9 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function PageLoading({ label = 'در حال بارگذاری…' }: { label?: string }) {
  return (
    <div className="page flex min-h-[50vh] items-center justify-center">
      <span className="inline-flex items-center gap-2 rounded-[10px] border border-line bg-surface px-4 py-2.5 t-caption text-ink-2">
        <Loader2 size={16} className="animate-spin text-accent" />
        {label}
      </span>
    </div>
  );
}

/** Inline error with a retry ("بارگذاری فایل ناموفق بود"). */
export function ErrorBanner({ title, text, onRetry, className }: { title: string; text?: string; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between gap-4 rounded-[10px] bg-unavailable-soft px-4 py-3', className)}>
      <div className="flex items-start gap-2">
        <TriangleAlert size={18} className="mt-0.5 shrink-0 text-unavailable" />
        <div className="flex flex-col">
          <span className="t-body-strong text-unavailable">{title}</span>
          {text && <span className="t-caption text-ink-2">{text}</span>}
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="S" icon={RefreshCw} onClick={onRetry}>
          تلاش دوباره
        </Button>
      )}
    </div>
  );
}

export function NoticeBanner({ children, tone = 'selection' }: { children: ReactNode; tone?: 'selection' | 'direction' | 'neutral' }) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-[10px] px-4 py-3 t-caption',
        tone === 'selection' && 'bg-selection-soft text-ink-2',
        tone === 'direction' && 'bg-direction-soft text-direction',
        tone === 'neutral' && 'bg-sunken text-ink-2',
      )}
    >
      <TriangleAlert size={16} className={tone === 'selection' ? 'text-selection' : undefined} />
      {children}
    </div>
  );
}

export function ConnectionError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="page py-16">
      <div className="mx-auto flex max-w-[640px] flex-col items-center gap-3 rounded-[14px] border border-line bg-surface p-8 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-sunken text-ink-2">
          <WifiOff size={22} />
        </span>
        <span className="t-h4 text-ink">اتصال برقرار نشد</span>
        <p className="t-body text-ink-3">فصل‌های دانلودشده هنوز در دسترس‌اند. برای بقیه، اتصال اینترنت را بررسی کنید.</p>
        <div className="flex items-center gap-3">
          <Button size="S" icon={RefreshCw} onClick={onRetry ?? (() => window.location.reload())}>
            تلاش دوباره
          </Button>
        </div>
      </div>
    </div>
  );
}
