import { cn } from '@/utils/format';

const TONES = [
  '#2F5D8A',
  '#7A5B3D',
  '#1F6B5C',
  '#8A3A48',
  '#5B6620',
  '#9A6100',
  '#6B6157',
  '#A3381F',
  '#2D4B6F',
];

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export const avatarTone = (seed: string) => TONES[hash(seed) % TONES.length];

const SIZE: Record<number, string> = {
  24: 'size-6 text-[10px]',
  32: 'size-8 t-caption-strong',
  36: 'size-9 t-caption-strong',
  40: 'size-10 t-caption-strong',
  48: 'size-12 t-body-strong',
  72: 'size-[72px] t-h3',
  96: 'size-24 t-h2',
};

export function Avatar({
  initials,
  seed,
  src,
  size = 40,
  ring,
  className,
}: {
  initials: string;
  seed?: string;
  /** profile photo URL from object storage */
  src?: string | null;
  size?: 24 | 32 | 36 | 40 | 48 | 72 | 96;
  ring?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-full text-inverse',
        SIZE[size] ?? 'size-10 t-caption-strong',
        ring && 'ring-2 ring-surface',
        className,
      )}
      style={src ? undefined : { background: avatarTone(seed ?? initials) }}
      aria-hidden
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}

/** Overlapping avatars ("و ۱٬۸۳۷ نفر دیگر"). */
export function AvatarStack({
  people,
  size = 32,
}: {
  people: { id: string; initials: string; avatarUrl?: string | null }[];
  size?: 24 | 32 | 40;
}) {
  return (
    <span className="inline-flex -space-x-2 space-x-reverse">
      {people.map((p) => (
        <Avatar key={p.id} initials={p.initials} seed={p.id} src={p.avatarUrl} size={size} ring />
      ))}
    </span>
  );
}
