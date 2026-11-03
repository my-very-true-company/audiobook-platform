import Link from 'next/link';
import { cn } from '@/utils/format';

export function Logo({ dark, className }: { dark?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      className={cn('inline-flex items-center gap-2.5', className)}
      aria-label="نوا — خانه"
    >
      <span className="flex size-8 items-center justify-center gap-[3px] rounded-[9px] bg-accent">
        {/* DOM order is right→left (RTL): visually 11px · 16px · 8px from the left */}
        <span className="h-2 w-[3px] rounded-sm bg-inverse" />
        <span className="h-4 w-[3px] rounded-sm bg-inverse" />
        <span className="h-[11px] w-[3px] rounded-sm bg-inverse" />
      </span>
      <span
        className={cn('text-2xl leading-[1.55] font-black', dark ? 'text-inverse' : 'text-ink')}
      >
        نوا
      </span>
    </Link>
  );
}
