'use client';

import { Pause, Play } from 'lucide-react';
import { get } from '@/lib/api';
import type { Grant } from '@/types/api';
import { usePlayer } from '@/providers/PlayerProvider';
import { clock, cn } from '@/utils/format';

/** Deterministic pseudo-waveform for a seed (no audio analysis needed in the list). */
export function waveform(seed: string, bars = 40) {
  let h = [...seed].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381);
  return Array.from({ length: bars }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    const base = 0.35 + 0.65 * Math.abs(Math.sin(i / 3.1 + (h % 7)));
    return Math.round(6 + base * 18 * ((h % 100) / 100 * 0.5 + 0.5));
  });
}

/**
 * Figma: Sample (Idle | Playing) — compact audio card for auditions, voice
 * samples and reference recordings. Playback goes through the global player.
 */
export function Sample({
  sampleKey,
  grantPath,
  durationSec,
  title,
  subtitle,
  className,
}: {
  sampleKey: string;
  grantPath: string;
  durationSec: number;
  title: string;
  subtitle?: string;
  className?: string;
}) {
  const player = usePlayer();
  const key = `sample:${sampleKey}`;
  const current = player.isCurrent(key);
  const playing = current && player.playing;
  const total = current && player.duration ? player.duration : durationSec;
  const progress = current && total ? player.position / total : 0;
  const bars = waveform(sampleKey);

  const onClick = () => {
    if (current) player.toggle();
    else
      void player.play({
        key,
        kind: 'sample',
        title,
        subtitle: subtitle ?? '',
        grant: () => get<Grant>(grantPath),
      });
  };

  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-[10px] border px-3 py-2.5',
        current ? 'border-accent bg-accent-tint' : 'border-line bg-paper',
        className,
      )}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={playing ? 'توقف' : 'پخش'}
        className={cn('flex size-9 shrink-0 items-center justify-center rounded-full text-inverse', current ? 'bg-accent' : 'bg-ink')}
      >
        {playing ? <Pause size={16} /> : <Play size={16} className="-translate-x-px" />}
      </button>
      <div className="flex h-6 flex-1 items-center gap-0.5 overflow-hidden" aria-hidden>
        {bars.map((h, i) => (
          <span
            key={i}
            className={cn('w-[3px] shrink-0 rounded-full', i / bars.length < progress ? 'bg-accent' : 'bg-line-strong')}
            style={{ height: h }}
          />
        ))}
      </div>
      <span className={cn('shrink-0 t-caption-strong', current ? 'text-accent' : 'text-ink-3')}>
        {current ? `${clock(player.position)} / ${clock(total)}` : clock(total)}
      </span>
    </div>
  );
}
