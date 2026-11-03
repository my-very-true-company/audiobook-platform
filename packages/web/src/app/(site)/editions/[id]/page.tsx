'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpLeft,
  Award,
  Bell,
  BellOff,
  Calendar,
  ChevronLeft,
  Clock,
  Download,
  Headphones,
  Info,
  Loader2,
  MicVocal,
  Play,
  Share2,
  Star,
  Wallet,
} from 'lucide-react';
import { PublicationStatus } from '@nava/domain';
import { errorMessage, get, post, put, del } from '@/lib/api';
import type { EditionPage, EpisodePublic, Grant, Review } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { usePlayer } from '@/providers/PlayerProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePlayEpisode } from '@/hooks/usePlayEpisode';
import { Cover } from '@/components/ui/Cover';
import { Avatar } from '@/components/ui/Avatar';
import { StageBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Rating, Tabs, TextArea } from '@/components/ui/Controls';
import { ChapterRow } from '@/components/cards/ChapterRow';
import { ReviewRow } from '@/components/cards/EditionRow';
import { EmptyState, ErrorBanner, ListSkeleton, Skeleton } from '@/components/states/States';
import { cn, compact, dec, duration, faDigits, jDate, num, percent, toman } from '@/utils/format';

type TabKey = 'chapters' | 'direction' | 'narrators' | 'reviews' | 'about';

const WEEKDAYS = [
  'یکشنبه‌ها',
  'دوشنبه‌ها',
  'سه‌شنبه‌ها',
  'چهارشنبه‌ها',
  'پنجشنبه‌ها',
  'جمعه‌ها',
  'شنبه‌ها',
];
const cadenceLabel = (s: EditionPage['releaseSchedule']) => {
  if (!s) return null;
  const day = s.weekday !== undefined ? `، ${WEEKDAYS[s.weekday]}` : '';
  if (s.cadence === 'weekly') return `انتشار هفتگی${day}`;
  if (s.cadence === 'biweekly') return `انتشار دوهفته یک‌بار${day}`;
  if (s.cadence === 'all_at_once') return 'انتشار یک‌جا';
  return null;
};

export default function EditionPageView() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['edition', id],
    queryFn: () => get<EditionPage>(`/editions/${id}`),
  });
  const [tab, setTab] = useState<TabKey>('chapters');

  if (isLoading) return <EditionSkeleton />;
  if (error || !data)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="این نسخه پیدا نشد"
          text={error ? errorMessage(error) : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );

  const go = (k: TabKey) => {
    setTab(k);
    document.getElementById(`sec-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex flex-col pb-20">
      <Hero data={data} />
      <div className="page pt-6">
        <Tabs
          value={tab}
          onChange={go}
          tabs={[
            {
              key: 'chapters',
              label: `فصل‌ها (${num(data.progress.planned || data.episodes.length)})`,
            },
            { key: 'direction', label: 'شیوهٔ اجرا' },
            { key: 'narrators', label: 'گویندگان' },
            { key: 'reviews', label: `نظرها (${num(data.rating.count)})` },
            { key: 'about', label: 'دربارهٔ کتاب' },
          ]}
        />
      </div>
      <div className="page flex flex-col-reverse gap-10 pt-8 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-12">
          <Chapters data={data} />
          <Narrators data={data} />
          <Reviews editionId={data.id} />
          <section id="sec-about" className="flex scroll-mt-24 flex-col gap-3">
            <h2 className="t-h2 text-ink">دربارهٔ کتاب</h2>
            <p className="t-body-l text-ink-2">{data.book.description}</p>
            <Link
              href={`/books/${data.bookId}`}
              className="flex items-center gap-1 t-label text-accent"
            >
              صفحهٔ کتاب و همهٔ نسخه‌هایش
              <ChevronLeft size={16} />
            </Link>
          </section>
        </div>
        <aside className="flex w-full shrink-0 flex-col gap-5 lg:w-[380px]">
          <BriefCard data={data} />
          <RatingCard data={data} />
          {data.otherEditions.length > 0 && <OtherEditions data={data} />}
        </aside>
      </div>
    </div>
  );
}

function Hero({ data }: { data: EditionPage }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { requireLogin } = useAuth();
  const playEpisode = usePlayEpisode();
  const official = data.publicationStatus === PublicationStatus.PUBLISHED;
  const entitled = !!data.viewer?.entitled;
  const resume = data.viewer?.resume;
  const firstListenable = data.episodes.find((e) => e.listenable);

  const checkout = useMutation({
    mutationFn: () =>
      post<{ purchaseId: string; redirectUrl: string }>(`/editions/${data.id}/checkout`),
    onSuccess: (r) => {
      window.location.href = r.redirectUrl;
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const follow = useMutation({
    mutationFn: () =>
      data.viewer?.following
        ? del(`/follows?targetType=edition&targetId=${data.id}`)
        : post('/follows', { targetType: 'edition', targetId: data.id }),
    onSuccess: () => {
      toast.success(
        data.viewer?.following
          ? 'دیگر اعلان فصل‌های تازه را نمی‌گیرید'
          : 'از انتشار فصل‌های تازه باخبر می‌شوید',
      );
      void qc.invalidateQueries({ queryKey: ['edition', data.id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const listen = () => {
    const ep = resume ? data.episodes.find((e) => e.id === resume.episodeId) : firstListenable;
    if (!ep) return;
    void playEpisode(data, ep, {
      queue: data.episodes,
      startAt: resume?.episodeId === ep.id ? resume.positionSec : undefined,
    });
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('پیوند نسخه کپی شد');
    } catch {
      toast.error('کپی پیوند ممکن نشد');
    }
  };

  return (
    <section className="bg-night text-night-text">
      <div className="page flex flex-col gap-6 pt-6 pb-10">
        <div className="flex items-center gap-2 t-caption text-night-muted">
          <Link href="/">کشف</Link>
          <ChevronLeft size={14} />
          <Link href={`/books/${data.bookId}`}>{data.book.title}</Link>
          <ChevronLeft size={14} />
          <span className="text-night-text">{data.title}</span>
        </div>
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start">
          <Cover
            title={data.book.title}
            author={data.book.author}
            tone={data.book.coverTone}
            src={data.book.coverUrl}
            size="L"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-night-text px-2.5 py-1 t-caption-strong text-ink">
                <Headphones size={14} />
                نسخهٔ صوتی
              </span>
              {data.isOfficial && (
                <span className="inline-flex items-center gap-1 rounded-full border border-night-muted px-2.5 py-1 t-caption-strong text-night-text">
                  <Award size={14} />
                  نسخهٔ رسمی
                </span>
              )}
              <StageBadge stage={data.stage} />
            </div>
            <h1 className="text-[38px] leading-[1.45] font-extrabold">{data.title}</h1>
            <Link href={`/books/${data.bookId}`} className="flex flex-wrap items-center gap-1.5">
              <span className="t-body text-night-muted">تفسیری از کتاب</span>
              <span className="t-body-strong">
                «{data.book.title}» نوشتهٔ {data.book.author}
                {data.book.translator && `، ترجمهٔ ${data.book.translator}`}
              </span>
              <ArrowUpLeft size={14} className="text-night-muted" />
            </Link>
            <p className="max-w-[640px] text-base leading-[1.85] text-night-muted">
              {data.summary}
            </p>
            <div className="flex flex-wrap items-center gap-7 py-1">
              {data.narrators.map((n) => (
                <Link key={n.id} href={`/narrators/${n.id}`} className="flex items-center gap-2.5">
                  <Avatar initials={n.initials} seed={n.id} size={40} />
                  <span className="flex flex-col">
                    <span className="t-body-strong">{n.displayName}</span>
                    {n.role && <span className="t-caption text-night-muted">{n.role}</span>}
                  </span>
                </Link>
              ))}
              {official && (
                <span className="flex items-center gap-2">
                  <Rating
                    value={data.rating.average}
                    count={data.rating.count}
                    className="[&_*]:!text-night-text"
                  />
                  <span className="t-caption text-night-muted">
                    {compact(data.listenerCount)} شنونده
                  </span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {firstListenable && (
                <Button icon={Play} onClick={listen}>
                  {resume
                    ? `ادامهٔ فصل ${num(resume.number)}`
                    : entitled
                      ? 'شروع شنیدن'
                      : 'شنیدن فصل‌های رایگان'}
                </Button>
              )}
              {official && !entitled && data.price.purchasable && (
                <Button
                  variant="secondary"
                  icon={Wallet}
                  loading={checkout.isPending}
                  onClick={() => requireLogin() && checkout.mutate()}
                >
                  خرید نسخهٔ کامل — {toman(data.price.amount)}
                </Button>
              )}
              {entitled && (
                <span className="inline-flex items-center gap-1.5 rounded-[10px] bg-night-raised px-3 py-2.5 t-caption-strong">
                  <Award size={16} />
                  این نسخه در کتابخانهٔ شماست
                </span>
              )}
              <button
                type="button"
                onClick={() => requireLogin() && follow.mutate()}
                aria-label={data.viewer?.following ? 'لغو دنبال‌کردن' : 'باخبر شدن از فصل‌های تازه'}
                className="flex size-10 items-center justify-center rounded-[10px] bg-night-raised text-night-text hover:bg-night-surface"
              >
                {data.viewer?.following ? <BellOff size={20} /> : <Bell size={20} />}
              </button>
              <button
                type="button"
                onClick={() => void share()}
                aria-label="اشتراک‌گذاری"
                className="flex size-10 items-center justify-center rounded-[10px] bg-night-raised text-night-text hover:bg-night-surface"
              >
                <Share2 size={20} />
              </button>
            </div>
          </div>
          <ProductionProgress data={data} />
        </div>
      </div>
    </section>
  );
}

function ProductionProgress({ data }: { data: EditionPage }) {
  const planned = data.progress.planned || data.episodes.length;
  const processing = data.episodes.find((e) => e.publicStage === 'processing');
  const recording = data.episodes.find((e) => e.publicStage === 'recording');
  const cadence = cadenceLabel(data.releaseSchedule);
  const done = data.progress.published >= planned && planned > 0;
  return (
    <div className="flex w-full shrink-0 flex-col gap-3.5 rounded-[14px] bg-night-surface p-5 lg:w-[320px]">
      <span className="t-overline text-night-muted">{done ? 'نسخهٔ کامل' : 'پیشرفت تولید'}</span>
      <div className="flex items-baseline gap-1.5">
        <span className="text-[36px] leading-[1.3] font-extrabold">
          {num(data.progress.published)}
        </span>
        <span className="t-body text-night-muted">از {num(planned)} فصل منتشر شده</span>
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-night-raised">
        <div
          className="h-full rounded bg-night-accent"
          style={{ width: `${planned ? (data.progress.published / planned) * 100 : 0}%` }}
        />
      </div>
      <div className="flex flex-col gap-2 t-caption">
        {processing && (
          <span className="flex items-center gap-2">
            <Loader2 size={14} className="text-night-muted" />
            فصل {num(processing.number)} در حال پردازش
          </span>
        )}
        {recording && (
          <span className="flex items-center gap-2">
            <MicVocal size={14} className="text-night-muted" />
            فصل {num(recording.number)} در حال ضبط
          </span>
        )}
        {cadence && !done && (
          <span className="flex items-center gap-2">
            <Calendar size={14} className="text-night-muted" />
            {cadence}
          </span>
        )}
        {data.productionDeadline && !done && (
          <span className="flex items-center gap-2">
            <Clock size={14} className="text-night-muted" />
            پایان تولید: {jDate(data.productionDeadline)}
          </span>
        )}
        {done && (
          <span className="flex items-center gap-2">
            <Clock size={14} className="text-night-muted" />
            {duration(data.progress.publishedDurationSec)} محتوای صوتی
          </span>
        )}
      </div>
      {data.price.freePreviewEpisodes > 0 && (
        <div className="flex items-center gap-2 rounded-[10px] bg-night-raised px-2.5 py-2 t-caption">
          <Info size={14} className="text-night-muted" />
          {num(data.price.freePreviewEpisodes)} فصل اول برای همه رایگان است
        </div>
      )}
    </div>
  );
}

function Chapters({ data }: { data: EditionPage }) {
  const player = usePlayer();
  const toast = useToast();
  const playEpisode = usePlayEpisode();
  const [showAll, setShowAll] = useState(false);
  const entitled = !!data.viewer?.entitled;
  const published = data.episodes.filter((e) => e.publicStage === 'published');
  const visible = showAll ? data.episodes : data.episodes.slice(0, 11);
  const hidden = data.episodes.length - visible.length;

  const play = (ep: EpisodePublic) => {
    if (player.track?.episodeId === ep.id) return player.toggle();
    void playEpisode(data, ep, {
      queue: data.episodes,
      startAt:
        ep.viewerProgress && !ep.viewerProgress.completed
          ? ep.viewerProgress.positionSec
          : undefined,
    });
  };

  const downloadAll = async () => {
    const eps = published.filter((e) => e.listenable);
    try {
      for (const ep of eps) {
        const g = await get<Grant>(`/playback/episodes/${ep.id}/download`);
        const a = document.createElement('a');
        a.href = g.url;
        a.download = `${data.book.title} - ${faDigits(ep.number)}.mp3`;
        a.click();
      }
      toast.success(`دانلود ${num(eps.length)} فصل آغاز شد`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <section id="sec-chapters" className="flex scroll-mt-24 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-[26px] leading-normal font-bold text-ink">فصل‌ها</h2>
          <span className="t-body text-ink-3">
            {num(published.length)} فصل منتشرشده، {duration(data.progress.publishedDurationSec)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {published.some((e) => e.listenable) && (
            <Button
              variant="ghost"
              size="S"
              icon={Play}
              onClick={() => play(published.find((e) => e.listenable)!)}
            >
              پخش همه
            </Button>
          )}
          {entitled && data.downloadsEnabled && (
            <Button variant="ghost" size="S" icon={Download} onClick={() => void downloadAll()}>
              دانلود فصل‌های خریداری‌شده
            </Button>
          )}
        </div>
      </div>
      {data.episodes.length ? (
        <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
          {visible.map((ep) => (
            <ChapterRow
              key={ep.id}
              episode={ep}
              playing={player.track?.episodeId === ep.id && player.playing}
              onPlay={() => play(ep)}
            />
          ))}
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="w-full px-4 py-3.5 text-center t-caption-strong text-ink-3 hover:bg-paper"
            >
              + {num(hidden)} فصل دیگر
            </button>
          )}
        </div>
      ) : (
        <EmptyState
          icon={MicVocal}
          title="هنوز فصلی برنامه‌ریزی نشده"
          text="پس از آغاز تولید، فصل‌ها اینجا یکی‌یکی منتشر می‌شوند."
        />
      )}
      {!entitled &&
        data.price.freePreviewEpisodes > 0 &&
        published.length > data.price.freePreviewEpisodes && (
          <p className="t-caption text-ink-3">
            برای شنیدن فصل‌های بعد از فصل {num(data.price.freePreviewEpisodes)}، نسخهٔ کامل را
            بخرید. خرید فقط به همین نسخه تعلق دارد.
          </p>
        )}
    </section>
  );
}

function BriefCard({ data }: { data: EditionPage }) {
  const brief = data.creativeBrief;
  return (
    <div
      id="sec-direction"
      className="flex scroll-mt-24 flex-col gap-3.5 rounded-[14px] border border-line bg-surface p-6"
    >
      <div className="flex flex-col gap-0.5">
        <span className="t-h4 text-ink">شیوهٔ اجرای این نسخه</span>
        {data.briefVoterCount > 0 && (
          <span className="t-caption text-ink-3">
            برگرفته از شرح خلاقانهٔ {num(data.briefVoterCount)} شنونده
          </span>
        )}
      </div>
      {brief ? (
        <>
          {brief.items.map((it) => (
            <div
              key={it.dimensionKey}
              className="flex items-center border-b border-line py-2 last:border-b-0"
            >
              <span className="w-24 shrink-0 t-caption text-ink-3">{it.label}</span>
              <span className="flex-1 t-body-strong text-ink">{it.value}</span>
            </div>
          ))}
          {brief.summary && <p className="t-caption text-ink-2">{brief.summary}</p>}
        </>
      ) : (
        <p className="t-body text-ink-3">{data.summary}</p>
      )}
    </div>
  );
}

function RatingCard({ data }: { data: EditionPage }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { user, requireLogin } = useAuth();
  const [open, setOpen] = useState(false);
  const [score, setScore] = useState(0);
  const [review, setReview] = useState('');
  const mine = useQuery({
    queryKey: ['my-rating', data.id],
    queryFn: () =>
      get<{ score: number; review: string | null } | null>(`/editions/${data.id}/my-rating`),
    enabled: !!user,
  });
  const rate = useMutation({
    mutationFn: () =>
      put(`/editions/${data.id}/rating`, { score, review: review.trim() || undefined }),
    onSuccess: () => {
      toast.success('امتیاز شما برای این نسخه ثبت شد');
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['edition', data.id] });
      void qc.invalidateQueries({ queryKey: ['my-rating', data.id] });
      void qc.invalidateQueries({ queryKey: ['edition-reviews', data.id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const dist = data.ratingDistribution ?? {};
  const total = Object.values(dist).reduce((a, b) => a + b, 0);
  const startRating = () => {
    if (!requireLogin()) return;
    setScore(mine.data?.score ?? 0);
    setReview(mine.data?.review ?? '');
    setOpen(true);
  };

  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-6">
      <div className="flex items-center justify-between">
        <span className="t-h4 text-ink">امتیاز شنوندگان</span>
        <span className="flex items-center gap-1.5">
          <Star size={16} className="fill-selection text-selection" />
          <span className="t-h3 text-ink">
            {data.rating.count ? dec(data.rating.average) : '—'}
          </span>
        </span>
      </div>
      {[5, 4, 3, 2, 1].map((s) => {
        const p = total ? Math.round(((dist[String(s)] ?? 0) / total) * 100) : 0;
        return (
          <div key={s} className="flex items-center gap-2.5">
            <span className="w-3 t-caption text-ink-3">{num(s)}</span>
            <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
              <div className="h-full rounded-full bg-selection" style={{ width: `${p}%` }} />
            </div>
            <span className="w-8 text-start t-caption text-ink-3">{percent(p)}</span>
          </div>
        );
      })}
      <span className="t-caption text-ink-3">امتیاز به همین نسخه تعلق دارد، نه به کتاب.</span>
      {open ? (
        <div className="flex flex-col gap-3 rounded-[10px] bg-paper p-3">
          <div className="flex items-center gap-1" role="radiogroup" aria-label="امتیاز">
            {[1, 2, 3, 4, 5].map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={score === s}
                onClick={() => setScore(s)}
                aria-label={`${num(s)} ستاره`}
              >
                <Star
                  size={24}
                  className={cn(s <= score ? 'fill-selection text-selection' : 'text-line-strong')}
                />
              </button>
            ))}
          </div>
          <TextArea
            value={review}
            onChange={(e) => setReview(e.target.value)}
            placeholder="نظرتان دربارهٔ اجرای این نسخه (اختیاری)"
            rows={3}
            maxLength={3000}
          />
          <div className="flex gap-2">
            <Button
              size="S"
              disabled={!score}
              loading={rate.isPending}
              onClick={() => rate.mutate()}
            >
              ثبت امتیاز
            </Button>
            <Button size="S" variant="ghost" onClick={() => setOpen(false)}>
              انصراف
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="secondary"
          size="S"
          icon={Star}
          className="self-start"
          onClick={startRating}
        >
          {mine.data ? `امتیاز شما: ${num(mine.data.score)} — ویرایش` : 'امتیاز به این نسخه'}
        </Button>
      )}
    </div>
  );
}

function OtherEditions({ data }: { data: EditionPage }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-surface p-6">
      <span className="t-h4 text-ink">نسخه‌های دیگر این کتاب</span>
      {data.otherEditions.map((e) => (
        <Link
          key={e.id}
          href={
            e.publicationStatus === PublicationStatus.PUBLISHED
              ? `/editions/${e.id}`
              : e.call
                ? `/calls/${e.call.id}`
                : `/books/${e.bookId}`
          }
          className="flex items-center gap-3 py-2"
        >
          <Cover title={e.book.title} tone={e.book.coverTone} size="XS" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="t-body-strong text-ink">{e.title}</span>
            <span className="truncate t-caption text-ink-3">
              {e.narrators.length ? e.narrators.map((n) => n.displayName).join('، ') : e.summary}
            </span>
          </span>
          <StageBadge stage={e.stage} />
        </Link>
      ))}
    </div>
  );
}

function Narrators({ data }: { data: EditionPage }) {
  return (
    <section id="sec-narrators" className="flex scroll-mt-24 flex-col gap-4">
      <h2 className="t-h2 text-ink">گویندگان این نسخه</h2>
      {data.narrators.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.narrators.map((n) => (
            <Link
              key={n.id}
              href={`/narrators/${n.id}`}
              className="flex items-center gap-3 rounded-[14px] border border-line bg-surface p-4 hover:border-line-strong"
            >
              <Avatar initials={n.initials} seed={n.id} size={48} />
              <span className="flex flex-col">
                <span className="t-body-strong text-ink">{n.displayName}</span>
                <span className="t-caption text-ink-3">{n.role || 'گوینده'}</span>
              </span>
              <ChevronLeft size={18} className="ms-auto text-ink-4" />
            </Link>
          ))}
        </div>
      ) : (
        <p className="t-body text-ink-3">گویندگان این نسخه هنوز انتخاب نشده‌اند.</p>
      )}
    </section>
  );
}

function Reviews({ editionId }: { editionId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['edition-reviews', editionId],
    queryFn: () => get<{ total: number; items: Review[] }>(`/editions/${editionId}/reviews`),
  });
  return (
    <section id="sec-reviews" className="flex scroll-mt-24 flex-col gap-2">
      <h2 className="t-h2 text-ink">نظر شنوندگان این نسخه</h2>
      {isLoading ? (
        <ListSkeleton rows={2} />
      ) : data?.items.length ? (
        <div className="flex flex-col rounded-[14px] border border-line bg-surface px-5">
          {data.items.map((r) => (
            <ReviewRow key={r.id} review={{ ...r, edition: null }} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Star}
          title="هنوز نظری نوشته نشده"
          text="اولین نفری باشید که دربارهٔ اجرای این نسخه می‌نویسد."
        />
      )}
    </section>
  );
}

function EditionSkeleton() {
  return (
    <div className="flex flex-col">
      <div className="bg-night py-10">
        <div className="page flex gap-10">
          <Skeleton className="h-[264px] w-[176px] opacity-20" />
          <div className="flex flex-1 flex-col gap-4">
            <Skeleton className="h-6 w-48 opacity-20" />
            <Skeleton className="h-12 w-2/3 opacity-20" />
            <Skeleton className="h-20 w-full opacity-20" />
          </div>
        </div>
      </div>
      <div className="page py-8">
        <ListSkeleton rows={4} />
      </div>
    </div>
  );
}
