'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { get } from '@/lib/api';
import type { EditionPage, NowPlaying } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { usePlayer } from '@/providers/PlayerProvider';
import { usePlayEpisode } from '@/hooks/usePlayEpisode';
import { Cover } from '@/components/ui/Cover';
import { Button } from '@/components/ui/Button';
import { ChapterRow } from '@/components/cards/ChapterRow';
import { EmptyState, ListSkeleton } from '@/components/states/States';
import { clock, cn, num } from '@/utils/format';

const SPEEDS = [0.8, 1, 1.2, 1.5, 2];
const SLEEP_OPTS: { label: string; value: number | 'chapter' | null }[] = [
  { label: 'خاموش', value: null },
  { label: '۱۵ دقیقه', value: 15 },
  { label: '۳۰ دقیقه', value: 30 },
  { label: '۴۵ دقیقه', value: 45 },
  { label: 'پایان فصل', value: 'chapter' },
];

export default function FullPlayerPage() {
  const router = useRouter();
  const { user } = useAuth();
  const player = usePlayer();
  const playEpisode = usePlayEpisode();
  const [chaptersOpen, setChaptersOpen] = useState(true);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);

  const resumeQuery = useQuery({
    queryKey: ['now-playing'],
    queryFn: () => get<NowPlaying | null>('/me/now-playing'),
    enabled: !player.track && !!user,
  });

  const editionQuery = useQuery({
    queryKey: ['edition', player.track?.editionId],
    queryFn: () => get<EditionPage>(`/editions/${player.track!.editionId}`),
    enabled: !!player.track?.editionId,
  });

  useEffect(() => {
    if (player.track || !resumeQuery.data) return;
    const np = resumeQuery.data;
    void (async () => {
      const edition = await get<EditionPage>(`/editions/${np.editionId}`);
      const ep = edition.episodes.find((e) => e.id === np.episode.id);
      if (ep?.listenable)
        void playEpisode(edition, ep, { queue: edition.episodes, startAt: np.positionSec });
    })();
  }, [player.track, resumeQuery.data, playEpisode]);

  const track = player.track;
  const progress = player.duration ? player.position / player.duration : 0;
  const queue = track?.queue ?? editionQuery.data?.episodes ?? [];
  const backHref = track?.editionId ? `/editions/${track.editionId}` : '/';

  if (!track && resumeQuery.isLoading) {
    return (
      <div className="flex min-h-[calc(100vh-84px)] items-center justify-center bg-night text-night-text">
        <ListSkeleton rows={2} />
      </div>
    );
  }

  if (!track && !resumeQuery.data) {
    return (
      <div className="flex min-h-[calc(100vh-84px)] flex-col items-center justify-center gap-6 bg-night px-4 text-night-text">
        <EmptyState
          icon={Play}
          title="چیزی در حال پخش نیست"
          text="از صفحهٔ یک نسخه یا کتابخانهٔ خود شروع به شنیدن کنید."
        />
        <div className="flex flex-wrap justify-center gap-3">
          <Button href="/library">کتابخانه</Button>
          <Button variant="secondary" href="/">
            کشف کتاب‌ها
          </Button>
        </div>
      </div>
    );
  }

  if (!track) {
    return (
      <div className="flex min-h-[calc(100vh-84px)] items-center justify-center bg-night text-night-text">
        <Loader2 className="animate-spin text-night-muted" size={32} />
      </div>
    );
  }

  const playFromQueue = async (episodeId: string) => {
    const ep = queue.find((e) => e.id === episodeId);
    if (!ep?.listenable || !track.editionId) return;
    const edition = editionQuery.data ?? (await get<EditionPage>(`/editions/${track.editionId}`));
    const full = edition.episodes.find((e) => e.id === episodeId) ?? ep;
    void playEpisode(edition, full, { queue: edition.episodes });
  };

  return (
    <div className="min-h-[calc(100vh-84px)] bg-night pb-28 text-night-text">
      <div className="page flex flex-col gap-8 py-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-1 t-caption text-night-muted hover:text-night-text"
          >
            <ChevronLeft size={18} />
            بازگشت
          </button>
          <div className="flex items-center gap-4">
            <Link href="/library" className="t-caption text-night-muted hover:text-night-text">
              کتابخانه
            </Link>
            <Link href={backHref} className="t-caption text-night-muted hover:text-night-text">
              صفحهٔ نسخه
            </Link>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-8">
          {track.cover && (
            <Cover
              title={track.cover.title}
              author={track.cover.author}
              tone={track.cover.tone}
              size="L"
              className="shadow-2xl"
            />
          )}
          <div className="flex w-full flex-col items-center gap-1 text-center">
            <h1 className="text-[28px] font-extrabold leading-snug">{track.title}</h1>
            <p className="t-body text-night-muted">{track.subtitle}</p>
          </div>

          <div className="flex w-full flex-col gap-2">
            <input
              type="range"
              min={0}
              max={player.duration || 1}
              step={1}
              value={player.position}
              onChange={(e) => player.seek(Number(e.target.value))}
              aria-label="موقعیت پخش"
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-night-raised accent-[var(--color-accent)]"
              style={{
                background: `linear-gradient(to left, var(--color-accent) ${progress * 100}%, var(--color-night-raised) ${progress * 100}%)`,
              }}
            />
            <div className="flex justify-between t-caption text-night-muted tabular-nums">
              <span>{clock(player.position)}</span>
              <span>{clock(player.duration)}</span>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={player.previous}
              aria-label="قبلی"
              className="text-night-muted hover:text-night-text"
            >
              <SkipForward size={22} />
            </button>
            <button
              type="button"
              onClick={() => player.skip(15)}
              aria-label="۱۵ ثانیه جلو"
              className="text-night-muted hover:text-night-text"
            >
              <RotateCw size={24} />
            </button>
            <button
              type="button"
              onClick={player.toggle}
              aria-label={player.playing ? 'توقف' : 'پخش'}
              className="flex size-16 items-center justify-center rounded-full bg-night-text text-night"
            >
              {player.loading ? (
                <Loader2 size={28} className="animate-spin" />
              ) : player.playing ? (
                <Pause size={28} />
              ) : (
                <Play size={28} className="-translate-x-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => player.skip(-15)}
              aria-label="۱۵ ثانیه عقب"
              className="text-night-muted hover:text-night-text"
            >
              <RotateCcw size={24} />
            </button>
            <button
              type="button"
              onClick={player.next}
              aria-label="بعدی"
              className="text-night-muted hover:text-night-text"
            >
              <SkipBack size={22} />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSpeedOpen((v) => !v);
                  setSleepOpen(false);
                }}
                className="flex items-center gap-1 rounded-[10px] border border-night-raised px-3 py-2 t-caption-strong"
              >
                {num(player.speed)}×
                <ChevronDown size={14} />
              </button>
              {speedOpen && (
                <div className="absolute top-full z-10 mt-1 min-w-[120px] rounded-[10px] border border-night-raised bg-night-surface py-1 shadow-lg">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        player.setSpeed(s);
                        setSpeedOpen(false);
                      }}
                      className={cn(
                        'block w-full px-4 py-2 text-start t-caption hover:bg-night-raised',
                        s === player.speed && 'text-night-accent',
                      )}
                    >
                      {num(s)}×
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSleepOpen((v) => !v);
                  setSpeedOpen(false);
                }}
                className="flex items-center gap-1 rounded-[10px] border border-night-raised px-3 py-2 t-caption-strong"
              >
                <Moon size={16} />
                خواب
                <ChevronDown size={14} />
              </button>
              {sleepOpen && (
                <div className="absolute top-full z-10 mt-1 min-w-[140px] rounded-[10px] border border-night-raised bg-night-surface py-1 shadow-lg">
                  {SLEEP_OPTS.map((o) => (
                    <button
                      key={String(o.value)}
                      type="button"
                      onClick={() => {
                        player.setSleep(o.value);
                        setSleepOpen(false);
                      }}
                      className="block w-full px-4 py-2 text-start t-caption hover:bg-night-raised"
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {queue.length > 0 && track.kind === 'episode' && editionQuery.data && (
          <div className="mx-auto w-full max-w-2xl">
            <button
              type="button"
              onClick={() => setChaptersOpen((v) => !v)}
              className="mb-3 flex w-full items-center justify-between t-h4 text-night-text"
            >
              فصل‌ها
              {chaptersOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
            {chaptersOpen && (
              <div className="overflow-hidden rounded-[14px] border border-night-muted bg-night-surface">
                {queue.map((ep) => {
                  const full = editionQuery.data!.episodes.find((e) => e.id === ep.id);
                  if (!full) return null;
                  return (
                    <ChapterRow
                      key={ep.id}
                      episode={full}
                      playing={player.track?.episodeId === ep.id && player.playing}
                      onPlay={() => void playFromQueue(ep.id)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
