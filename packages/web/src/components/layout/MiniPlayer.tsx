'use client';

import Link from 'next/link';
import {
  Bookmark,
  ChevronDown,
  ListMusic,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
} from 'lucide-react';
import { post } from '@/lib/api';
import { usePlayer } from '@/providers/PlayerProvider';
import { useToast } from '@/providers/ToastProvider';
import { Cover } from '@/components/ui/Cover';
import { clock, dec, cn } from '@/utils/format';

const SPEEDS = [0.8, 1, 1.2, 1.5, 2];

export function MiniPlayer() {
  const p = usePlayer();
  const toast = useToast();
  if (!p.track) return null;
  const t = p.track;
  const progress = p.duration ? p.position / p.duration : 0;

  const bookmark = async () => {
    if (!t.episodeId) return;
    await post('/bookmarks', { episodeId: t.episodeId, positionSec: Math.round(p.position) });
    toast.success(`نشانه در ${clock(p.position)} ذخیره شد`);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-night text-night-text">
      <div className="mx-auto flex h-[84px] max-w-[1440px] items-center justify-between gap-6 px-4 md:px-8">
        {/* now playing (right) */}
        <div className="flex w-[360px] min-w-0 items-center gap-3.5">
          {t.cover && (
            <Cover title={t.cover.title} author={t.cover.author} tone={t.cover.tone} size="XS" />
          )}
          <div className="flex min-w-0 flex-col">
            <span className="truncate t-body-strong">{t.title}</span>
            <span className="truncate t-caption text-night-muted">{t.subtitle}</span>
          </div>
        </div>

        {/* transport (center) */}
        <div className="hidden w-[560px] flex-col items-center gap-2 md:flex">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={p.previous}
              aria-label="فصل قبل"
              className="text-night-muted hover:text-night-text"
            >
              <SkipForward size={18} />
            </button>
            <button type="button" onClick={() => p.skip(30)} aria-label="۳۰ ثانیه جلو">
              <RotateCw size={20} />
            </button>
            <button
              type="button"
              onClick={p.toggle}
              aria-label={p.playing ? 'توقف' : 'پخش'}
              className="flex size-11 items-center justify-center rounded-full bg-night-text text-night"
            >
              {p.loading ? (
                <Loader2 size={20} className="animate-spin" />
              ) : p.playing ? (
                <Pause size={20} />
              ) : (
                <Play size={20} className="-translate-x-px" />
              )}
            </button>
            <button type="button" onClick={() => p.skip(-15)} aria-label="۱۵ ثانیه عقب">
              <RotateCcw size={20} />
            </button>
            <button
              type="button"
              onClick={p.next}
              aria-label="فصل بعد"
              className="text-night-muted hover:text-night-text"
            >
              <SkipBack size={18} />
            </button>
          </div>
          <div className="flex w-full items-center gap-3">
            <span className="t-caption text-night-muted tabular-nums">{clock(p.position)}</span>
            <input
              type="range"
              min={0}
              max={p.duration || 1}
              step={1}
              value={p.position}
              onChange={(e) => p.seek(Number(e.target.value))}
              aria-label="موقعیت پخش"
              className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-night-raised accent-[var(--color-accent)]"
              style={{
                background: `linear-gradient(to left, var(--color-accent) ${progress * 100}%, var(--color-night-raised) ${progress * 100}%)`,
              }}
            />
            <span className="t-caption text-night-muted tabular-nums">
              -{clock(Math.max(0, p.duration - p.position))}
            </span>
          </div>
        </div>

        {/* tools (left) */}
        <div className="flex w-[360px] items-center justify-end gap-[18px] text-night-muted">
          <button
            type="button"
            onClick={() => p.setSpeed(SPEEDS[(SPEEDS.indexOf(p.speed) + 1) % SPEEDS.length])}
            className="rounded-md border border-night-raised px-2 py-1 t-caption-strong text-night-text"
            aria-label="سرعت پخش"
          >
            {dec(p.speed).replace('٫۰', '')}×
          </button>
          <button
            type="button"
            onClick={() => p.setSleep(p.sleepAt ? null : 'chapter')}
            aria-label="زمان‌سنج خواب"
            className={cn(p.sleepAt !== null && 'text-accent')}
          >
            <Moon size={18} />
          </button>
          {t.kind === 'episode' && (
            <button type="button" onClick={bookmark} aria-label="نشانه‌گذاری">
              <Bookmark size={18} />
            </button>
          )}
          {t.editionId && (
            <Link href={`/editions/${t.editionId}#chapters`} aria-label="فصل‌ها">
              <ListMusic size={18} />
            </Link>
          )}
          <Volume2 size={18} aria-hidden />
          {t.kind === 'episode' && (
            <Link href="/player" aria-label="پخش‌کنندهٔ تمام‌صفحه">
              <ChevronDown size={18} className="rotate-180" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
