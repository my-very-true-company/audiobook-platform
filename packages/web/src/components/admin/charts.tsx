'use client';

import type { ReactNode } from 'react';
import { cn, num } from '@/utils/format';

export interface ChartSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

const PALETTE = [
  '#c2452d',
  '#2f5d8a',
  '#1f6b5c',
  '#9a6100',
  '#5b6620',
  '#8a3a48',
  '#6b6157',
  '#2d4b6f',
];

export function chartColor(i: number) {
  return PALETTE[i % PALETTE.length];
}

/** Horizontal bar chart — good for queues / status breakdowns. */
export function HBarChart({
  items,
  emptyText = 'داده‌ای نیست',
  className,
}: {
  items: ChartSlice[];
  emptyText?: string;
  className?: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  if (!items.length || items.every((i) => i.value === 0)) {
    return <p className="py-10 text-center t-body text-ink-3">{emptyText}</p>;
  }
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {items.map((item) => (
        <div key={item.key} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="truncate t-caption-strong text-ink-2">{item.label}</span>
            <span className="shrink-0 t-caption tabular-nums text-ink-3">{num(item.value)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-sunken">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: item.value <= 0 ? '0%' : `${Math.max(6, (item.value / max) * 100)}%`,
                background: item.color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Donut chart for share breakdowns (revenue, mix). */
export function DonutChart({
  items,
  centerLabel,
  centerValue,
  emptyText = 'داده‌ای نیست',
  className,
}: {
  items: ChartSlice[];
  centerLabel?: string;
  centerValue?: string;
  emptyText?: string;
  className?: string;
}) {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!items.length || total <= 0) {
    return <p className="py-10 text-center t-body text-ink-3">{emptyText}</p>;
  }

  const size = 168;
  const stroke = 22;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className={cn('flex flex-col items-center gap-5 sm:flex-row sm:items-center', className)}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#efeae1" strokeWidth={stroke} />
          {items.map((item) => {
            const len = (item.value / total) * c;
            const dash = `${len} ${c - len}`;
            const el = (
              <circle
                key={item.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={item.color}
                strokeWidth={stroke}
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        {(centerLabel || centerValue) && (
          <div className="pointer-events-none absolute inset-0 flex rotate-0 flex-col items-center justify-center text-center">
            {centerValue && <span className="t-h4 text-ink tabular-nums">{centerValue}</span>}
            {centerLabel && <span className="t-caption text-ink-3">{centerLabel}</span>}
          </div>
        )}
      </div>
      <ul className="flex w-full flex-col gap-2.5">
        {items.map((item) => (
          <li key={item.key} className="flex items-center gap-2.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: item.color }} />
            <span className="min-w-0 flex-1 truncate t-caption text-ink-2">{item.label}</span>
            <span className="t-caption-strong tabular-nums text-ink">
              {Math.round((item.value / total) * 100)}٪
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Vertical spark bars — activity over days. */
export function SparkBars({
  items,
  emptyText = 'داده‌ای نیست',
  className,
}: {
  items: { key: string; label: string; value: number }[];
  emptyText?: string;
  className?: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  if (!items.length) {
    return <p className="py-10 text-center t-body text-ink-3">{emptyText}</p>;
  }
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex h-36 items-end gap-1.5">
        {items.map((item) => {
          const h = item.value === 0 ? 4 : Math.max(8, (item.value / max) * 100);
          return (
            <div key={item.key} className="group relative flex h-full flex-1 flex-col justify-end">
              <div
                className="w-full rounded-t-md bg-accent/80 transition-colors group-hover:bg-accent"
                style={{ height: `${h}%` }}
                title={`${item.label}: ${num(item.value)}`}
              />
              <div className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-0.5 t-caption text-inverse group-hover:block">
                {num(item.value)}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between t-caption text-ink-3">
        <span>{items[0]?.label}</span>
        <span>{items[items.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function ChartCard({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5', className)}>
      <div>
        <h3 className="t-h4 text-ink">{title}</h3>
        {description && <p className="mt-0.5 t-caption text-ink-3">{description}</p>}
      </div>
      {children}
    </section>
  );
}
