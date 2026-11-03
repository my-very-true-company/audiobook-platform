'use client';

import { CircleCheck, Clock, Loader2, Lock, MicVocal, Pause, Play } from 'lucide-react';
import type { EpisodePublic } from '@/types/api';
import { cn, duration, faDigits, jDate } from '@/utils/format';

const STATUS = {
  published: { label: 'منتشر شده', icon: CircleCheck, cls: 'bg-published-soft text-published' },
  processing: { label: 'در حال پردازش', icon: Loader2, cls: 'bg-selection-soft text-selection' },
  recording: { label: 'در حال تولید', icon: MicVocal, cls: 'bg-production-soft text-production' },
  upcoming: { label: 'به‌زودی', icon: Clock, cls: 'bg-demand-soft text-demand' },
} as const;

export function ChapterRow({
  episode,
  playing,
  locked,
  onPlay,
}: {
  episode: EpisodePublic;
  playing?: boolean;
  locked?: boolean;
  onPlay?: () => void;
}) {
  const st = STATUS[episode.publicStage];
  const published = episode.publicStage === 'published';
  const canPlay = published && episode.listenable && !locked;
  const ActionIcon = canPlay
    ? playing
      ? Pause
      : Play
    : published
      ? Lock
      : episode.publicStage === 'processing'
        ? Loader2
        : episode.publicStage === 'recording'
          ? MicVocal
          : Lock;

  let sub: string;
  if (published) {
    sub = duration(episode.durationSec);
    if (
      episode.viewerProgress &&
      !episode.viewerProgress.completed &&
      episode.viewerProgress.positionSec > 30
    )
      sub += `، ${duration(episode.viewerProgress.positionSec)} گوش داده‌اید`;
    if (episode.viewerProgress?.completed) sub += '، شنیده‌اید';
    if (episode.free) sub += ' · رایگان';
  } else if (episode.publicStage === 'processing') sub = 'در حال پردازش و بازبینی کیفی';
  else if (episode.publicStage === 'recording') sub = 'در حال ضبط';
  else
    sub = episode.scheduledPublishAt
      ? `انتشار: ${jDate(episode.scheduledPublishAt)}`
      : 'در برنامهٔ تولید';

  return (
    <div className="flex items-center gap-4 border-b border-line bg-surface px-4 py-3.5 last:border-b-0">
      <span className="w-6 shrink-0 text-center text-lg leading-[1.4] font-bold text-ink-4">
        {faDigits(String(episode.number).padStart(2, '0'))}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className={cn('truncate t-body-strong', published ? 'text-ink' : 'text-ink-2')}>
          {episode.title}
        </span>
        <span className="t-caption text-ink-3">{sub}</span>
      </div>
      <span
        className={cn(
          'hidden items-center gap-1.5 rounded-full px-2.5 py-1 t-caption-strong sm:inline-flex',
          st.cls,
        )}
      >
        <st.icon size={14} />
        {st.label}
      </span>
      <button
        type="button"
        disabled={!canPlay}
        onClick={onPlay}
        aria-label={canPlay ? 'پخش فصل' : 'غیرقابل پخش'}
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-full',
          canPlay ? 'bg-ink text-inverse hover:bg-ink-2' : 'bg-sunken text-ink-3',
        )}
      >
        <ActionIcon size={18} className={cn(ActionIcon === Loader2 && 'animate-spin')} />
      </button>
    </div>
  );
}
