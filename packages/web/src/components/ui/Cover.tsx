import { cn } from '@/utils/format';

/**
 * Figma: Cover (Size=XS|S|M|L). Generated covers (no artwork): background,
 * accent band and ink per book. Palettes are the ones used in the design.
 */
interface Palette {
  bg: string;
  band: string;
  ink: string;
}

const PALETTES: Record<string, Palette> = {
  crimson: { bg: '#5B2B27', band: '#E2B07A', ink: '#F3E6D8' },
  slate: { bg: '#22211F', band: '#C2452D', ink: '#ECE6DA' },
  rose: { bg: '#B3808B', band: '#2A1A1E', ink: '#2A1A1E' },
  olive: { bg: '#6A7D59', band: '#F1EFE6', ink: '#F1EFE6' },
  sand: { bg: '#CDB89A', band: '#2A2017', ink: '#2A2017' },
  amber: { bg: '#8A3A48', band: '#F7E7E2', ink: '#F7E7E2' },
  ink: { bg: '#15223B', band: '#C2452D', ink: '#E3DFD6' },
  sky: { bg: '#2D4B6F', band: '#F4E9C9', ink: '#F4E9C9' },
  fog: { bg: '#E8E3D8', band: '#1C1A17', ink: '#1C1A17' },
  ash: { bg: '#3A3935', band: '#9C8A6A', ink: '#DAD3C5' },
  earth: { bg: '#8A5A33', band: '#F0D9B5', ink: '#F7EBDD' },
  jungle: { bg: '#D7A23F', band: '#2B1D0E', ink: '#2B1D0E' },
  saffron: { bg: '#D9A441', band: '#3D2A0E', ink: '#3D2A0E' },
  night: { bg: '#2B2440', band: '#E8C979', ink: '#EDE7F5' },
  wine: { bg: '#4A1F2A', band: '#D9B38C', ink: '#F2E4DA' },
  pearl: { bg: '#DCD5C8', band: '#7A2E2A', ink: '#2A2420' },
};

const FALLBACK: Palette = PALETTES.slate;

export const paletteOf = (tone?: string | null) => (tone && PALETTES[tone]) || FALLBACK;

type Size = 'XS' | 'S' | 'M' | 'L' | 'XL';

const SIZES: Record<Size, { box: string; pad: string; band: string; title: string; author: string; spine: string; gap: string }> = {
  XS: { box: 'w-12 h-[72px]', pad: 'p-2', band: 'w-4 h-0.5', title: 'hidden', author: 'hidden', spine: 'w-[3px]', gap: 'gap-1.5' },
  S: { box: 'w-[88px] h-[132px]', pad: 'pt-[13px] pe-[15px] pb-[9px] ps-[9px]', band: 'w-6 h-[3px]', title: 'text-[11px] leading-[1.65] font-semibold', author: 'text-[9px] leading-[1.7]', spine: 'w-1.5', gap: 'gap-1.5' },
  M: { box: 'w-[132px] h-[198px]', pad: 'pt-4 pe-[18px] pb-3 ps-3', band: 'w-6 h-[3px]', title: 't-h4', author: 't-caption', spine: 'w-1.5', gap: 'gap-1.5' },
  L: { box: 'w-[176px] h-[264px]', pad: 'pt-[18px] pe-5 pb-3.5 ps-3.5', band: 'w-6 h-[3px]', title: 't-h3', author: 't-caption', spine: 'w-1.5', gap: 'gap-2.5' },
  XL: { box: 'w-[220px] h-[330px]', pad: 'pt-6 pe-6 pb-5 ps-5', band: 'w-8 h-1', title: 't-h2', author: 't-body', spine: 'w-2', gap: 'gap-3' },
};

export function Cover({
  title,
  author,
  tone,
  src,
  size = 'M',
  className,
}: {
  title: string;
  author?: string;
  tone?: string | null;
  /** cover image URL from object storage (falls back to generated palette) */
  src?: string | null;
  size?: Size;
  className?: string;
}) {
  const p = paletteOf(tone);
  const s = SIZES[size];
  if (src) {
    return (
      <div
        className={cn(
          'relative shrink-0 overflow-hidden rounded-[3px] shadow-[0_4px_16px_-2px_rgba(28,26,23,0.08)]',
          s.box,
          className,
        )}
        aria-hidden
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="size-full object-cover" />
        <span className={cn('absolute inset-y-0 right-0', s.spine)} style={{ background: 'rgba(0,0,0,0.14)' }} />
      </div>
    );
  }
  return (
    <div
      className={cn('relative flex shrink-0 flex-col justify-between rounded-[3px] shadow-[0_4px_16px_-2px_rgba(28,26,23,0.08)]', s.box, s.pad, className)}
      style={{ background: p.bg, color: p.ink }}
      aria-hidden
    >
      <div className={cn('flex flex-col items-start', s.gap)}>
        <span className={cn('block', s.band)} style={{ background: p.band }} />
        <span className={cn('block w-full text-start', s.title)}>{title}</span>
      </div>
      {author && <span className={cn('block w-full text-start opacity-80', s.author)}>{author}</span>}
      {/* the spine sits on the right — Persian books open right to left */}
      <span className={cn('absolute inset-y-0 right-0', s.spine)} style={{ background: 'rgba(0,0,0,0.14)' }} />
    </div>
  );
}
