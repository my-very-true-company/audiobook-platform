import { Check } from 'lucide-react';
import { cn, percent } from '@/utils/format';

export function Progress({
  value,
  className,
  tone = 'accent',
  height = 6,
}: {
  value: number;
  className?: string;
  tone?: 'accent' | 'muted' | 'published';
  height?: number;
}) {
  const v = Math.max(0, Math.min(1, value));
  const fill = tone === 'accent' ? 'bg-accent' : tone === 'published' ? 'bg-published' : 'bg-ink-4';
  return (
    <div
      className={cn('flex w-full overflow-hidden rounded-full bg-sunken', className)}
      style={{ height }}
    >
      <div className={cn('h-full rounded-full', fill)} style={{ width: `${v * 100}%` }} />
    </div>
  );
}

export function PrefBar({
  label,
  percent: pct,
  leading,
  className,
}: {
  label: string;
  percent: number;
  leading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <span className={leading ? 't-body-strong text-ink' : 't-body text-ink-2'}>{label}</span>
          {leading && (
            <span className="rounded bg-accent-soft px-1.5 py-px t-overline text-accent">
              پیشتاز
            </span>
          )}
        </span>
        <span className={leading ? 't-body-strong text-ink' : 't-body text-ink-3'}>
          {percent(pct)}
        </span>
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-sunken">
        <div
          className={cn('h-full rounded', leading ? 'bg-accent' : 'bg-ink-4')}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export const JOURNEY_STEPS = [
  'تقاضای شنوندگان',
  'شیوهٔ اجرا',
  'فراخوان گوینده',
  'انتخاب',
  'تولید نسخه',
  'شنیدن',
];

export function Lifecycle({
  step,
  className,
  steps = JOURNEY_STEPS,
}: {
  step: number;
  className?: string;
  steps?: string[];
}) {
  return (
    <ol className={cn('flex w-full items-start', className)}>
      {steps.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const current = n === step;
        return (
          <li key={label} className="contents">
            {i > 0 && (
              <span
                className={cn('mt-[13px] h-0.5 min-w-4 flex-1', n <= step ? 'bg-ink' : 'bg-line')}
              />
            )}
            <span className="flex w-24 shrink-0 flex-col items-center gap-2">
              <span
                className={cn(
                  'flex size-7 items-center justify-center rounded-full t-caption-strong',
                  done && 'bg-ink text-inverse',
                  current && 'bg-accent text-inverse',
                  !done && !current && 'border-[1.5px] border-line-strong bg-surface text-ink-3',
                )}
              >
                {done ? <Check size={14} strokeWidth={2.5} /> : n.toLocaleString('fa-IR')}
              </span>
              <span
                className={cn(
                  'text-center',
                  current
                    ? 't-caption-strong text-ink'
                    : done
                      ? 't-caption text-ink'
                      : 't-caption text-ink-3',
                )}
              >
                {label}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
