'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  Check,
  ChevronLeft,
  Headphones,
  Info,
  Megaphone,
  MicVocal,
  Play,
  Plus,
  Scale,
  Share2,
  Users,
  Vote,
} from 'lucide-react';
import { BookJourneyStage, PublicationStatus, RightsStatus } from '@nava/domain';
import { del, errorMessage, get, post, put } from '@/lib/api';
import type { BookPage, EditionCard, Grant, Proposal } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { usePlayer } from '@/providers/PlayerProvider';
import { useToast } from '@/providers/ToastProvider';
import { Cover } from '@/components/ui/Cover';
import { AvatarStack } from '@/components/ui/Avatar';
import { RightsBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip, Tabs } from '@/components/ui/Controls';
import { PrefBar } from '@/components/ui/Progress';
import { EditionRow, ProposalCard, ReviewRow } from '@/components/cards/EditionRow';
import { EmptyState, ErrorBanner, ListSkeleton, Skeleton } from '@/components/states/States';
import { useSupportBook } from '@/hooks/useActions';
import { cn, faDigits, jDate, num } from '@/utils/format';

type TabKey = 'editions' | 'about' | 'reviews' | 'proposals' | 'direction';
type Filter = 'all' | 'published' | 'forming';

const STAGE_ORDER = [
  BookJourneyStage.GATHERING_DEMAND,
  BookJourneyStage.DIRECTION_ACTIVE,
  BookJourneyStage.CASTING_OPEN,
  BookJourneyStage.SELECTING,
  BookJourneyStage.IN_PRODUCTION,
];
const stageIndex = (s: BookJourneyStage) => {
  if (s === BookJourneyStage.NARRATORS_SELECTED) return 4;
  if (
    s === BookJourneyStage.UNDER_REVIEW ||
    s === BookJourneyStage.PUBLISHED ||
    s === BookJourneyStage.COMPLETED
  )
    return 5;
  const i = STAGE_ORDER.indexOf(s);
  return i < 0 ? 0 : i;
};

export default function BookPageView() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['book', id],
    queryFn: () => get<BookPage>(`/books/${id}`),
  });
  const [tab, setTab] = useState<TabKey>('editions');

  if (isLoading) return <BookSkeleton />;
  if (error || !data)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="این کتاب پیدا نشد"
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
      <div className="page flex items-center gap-2 pt-6 t-caption text-ink-3">
        <Link href="/">خانه</Link>
        <ChevronLeft size={14} />
        <Link href="/search">کتاب‌ها</Link>
        <ChevronLeft size={14} />
        <span className="text-ink">{data.book.title}</span>
      </div>

      <Hero data={data} />

      <div className="page pt-8">
        <div className="flex items-start gap-3 rounded-xl border border-line bg-surface px-5 py-4">
          <Info size={18} className="mt-0.5 shrink-0 text-ink-3" />
          <p className="t-body text-ink-2">
            <strong className="t-body-strong text-ink">کتاب با نسخهٔ صوتی فرق دارد.</strong> هر کتاب
            می‌تواند چند نسخهٔ صوتی با شیوهٔ اجرا و گویندگان متفاوت داشته باشد. امتیاز و نظرها همیشه
            به یک نسخهٔ مشخص تعلق دارند.
          </p>
        </div>
      </div>

      <div className="page pt-8">
        <Tabs
          value={tab}
          onChange={go}
          tabs={[
            { key: 'editions', label: `نسخه‌های صوتی (${num(data.editions.length)})` },
            { key: 'about', label: 'دربارهٔ کتاب' },
            { key: 'reviews', label: `نظرها (${num(data.counts.reviews)})` },
            { key: 'proposals', label: `پیشنهادهای اجرا (${num(data.counts.proposals)})` },
            { key: 'direction', label: 'شیوهٔ اجرا از نگاه جامعه' },
          ]}
        />
      </div>

      <div className="page flex flex-col-reverse gap-8 pt-8 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-12">
          <EditionsSection data={data} />
          <section id="sec-about" className="flex scroll-mt-24 flex-col gap-4">
            <h2 className="t-h2 text-ink">دربارهٔ کتاب</h2>
            <p className="t-body-l whitespace-pre-line text-ink-2">{data.book.description}</p>
            <dl className="grid grid-cols-2 gap-4 rounded-[14px] border border-line bg-surface p-5 md:grid-cols-3">
              {[
                ['نویسنده', data.book.author],
                ['مترجم', data.book.translator],
                ['عنوان اصلی', data.book.originalTitle],
                ['ناشر', data.book.publisher],
                [
                  'انتشار نخست',
                  data.book.firstPublishedYear && faDigits(String(data.book.firstPublishedYear)),
                ],
                ['شابک', data.book.isbn],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k as string} className="flex flex-col gap-1">
                    <dt className="t-caption text-ink-3">{k}</dt>
                    <dd className="t-body-strong text-ink">{v}</dd>
                  </div>
                ))}
            </dl>
          </section>
          <ProposalsSection data={data} />
          <section id="sec-reviews" className="flex scroll-mt-24 flex-col gap-2">
            <h2 className="t-h2 text-ink">نظر شنوندگان</h2>
            <p className="t-body text-ink-3">هر نظر به نسخه‌ای که شنونده گوش داده تعلق دارد.</p>
            {data.reviews.length ? (
              <div className="flex flex-col rounded-[14px] border border-line bg-surface px-5">
                {data.reviews.map((r) => (
                  <ReviewRow key={r.id} review={r} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Headphones}
                title="هنوز نظری ثبت نشده"
                text="پس از انتشار نخستین نسخه، شنوندگان می‌توانند امتیاز بدهند."
              />
            )}
          </section>
        </div>
        <aside
          id="sec-direction"
          className="flex w-full shrink-0 scroll-mt-24 flex-col gap-5 lg:w-[380px]"
        >
          <CommunityPrefs data={data} />
          {data.formingEdition && data.formingEdition.stage !== BookJourneyStage.UNAVAILABLE && (
            <Timeline data={data} edition={data.formingEdition} />
          )}
        </aside>
      </div>
    </div>
  );
}

function Hero({ data }: { data: BookPage }) {
  const { book, rights, editions } = data;
  const player = usePlayer();
  const toast = useToast();
  const qc = useQueryClient();
  const { requireLogin } = useAuth();
  const official = editions.filter((e) => e.publicationStatus === PublicationStatus.PUBLISHED);
  const best = official[0] ?? null;

  const listen = async (e: EditionCard) => {
    const eps = await get<{ id: string; number: number; title: string; listenable: boolean }[]>(
      `/editions/${e.id}/episodes`,
    );
    const first = eps.find((x) => x.listenable);
    if (!first) return toast.error('هنوز فصلی برای شنیدن منتشر نشده است');
    void player.play({
      key: `episode:${first.id}`,
      kind: 'episode',
      title: book.title,
      subtitle: `فصل ${num(first.number)}، ${e.title}`,
      cover: { title: book.title, author: book.author, tone: book.coverTone },
      editionId: e.id,
      episodeId: first.id,
      episodeNumber: first.number,
      queue: eps,
      grant: () => get<Grant>(`/playback/episodes/${first.id}`),
    });
  };

  const save = async () => {
    if (!best || !requireLogin()) return;
    try {
      if (best.viewer?.saved) {
        await del(`/me/library/${best.id}`);
        toast.success('از کتابخانه حذف شد');
      } else {
        await put(`/me/library/${best.id}`);
        toast.success(`«${best.title}» به کتابخانه اضافه شد`);
      }
      void qc.invalidateQueries({ queryKey: ['book'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('پیوند کتاب کپی شد');
    } catch {
      toast.error('کپی پیوند ممکن نشد');
    }
  };

  return (
    <section className="page flex flex-col gap-10 pt-8 lg:flex-row lg:items-start">
      <div className="flex flex-1 flex-col gap-8 md:flex-row">
        <Cover title={book.title} author={book.author} tone={book.coverTone} src={book.coverUrl} size="L" />
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 t-caption-strong text-inverse">
              <BookOpen size={14} />
              کتاب
            </span>
            {book.genres.map((g) => (
              <span key={g} className="rounded-full bg-sunken px-3 py-1 t-caption text-ink-2">
                {g}
              </span>
            ))}
          </div>
          <h1 className="text-[40px] leading-[1.35] font-extrabold text-ink">{book.title}</h1>
          <div className="flex flex-wrap items-center gap-3 t-body text-ink-2">
            {[
              book.author && `نویسنده: ${book.author}`,
              book.translator && `مترجم: ${book.translator}`,
              book.firstPublishedYear &&
                `انتشار نخست: ${faDigits(String(book.firstPublishedYear))}`,
            ]
              .filter(Boolean)
              .map((t, i) => (
                <span key={t as string} className="flex items-center gap-3">
                  {i > 0 && <span className="h-4 w-px bg-line-strong" />}
                  {t}
                </span>
              ))}
          </div>
          <p className="t-body-l line-clamp-4 text-ink-2">{book.description}</p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 t-body-strong text-ink">
              <Headphones size={16} />
              {num(data.counts.published)} نسخهٔ منتشرشده
              {data.counts.forming > 0 && ` · ${num(data.counts.forming)} نسخه در حال شکل‌گیری`}
            </span>
            <RightsBadge status={rights.status} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {best && (
              <Button icon={Play} onClick={() => void listen(best)}>
                شنیدن {best.title}
              </Button>
            )}
            {best && (
              <Button
                variant="secondary"
                icon={best.viewer?.saved ? Check : Plus}
                onClick={() => void save()}
              >
                {best.viewer?.saved ? 'در کتابخانهٔ شما' : 'افزودن به کتابخانه'}
              </Button>
            )}
            <Button variant="ghost" icon={Share2} onClick={() => void share()}>
              اشتراک‌گذاری
            </Button>
          </div>
        </div>
      </div>
      <DemandBox data={data} />
    </section>
  );
}

function DemandBox({ data }: { data: BookPage }) {
  const support = useSupportBook();
  const r = data.request;
  const supporters = r?.demand.supporters ?? 0;
  const others = Math.max(0, supporters - (r?.recentSupporters.length ?? 0));

  return (
    <div className="flex w-full shrink-0 flex-col gap-4 rounded-[14px] border border-line bg-surface p-6 lg:w-[340px]">
      <span className="flex items-center gap-1.5 t-overline text-ink-3">
        <Users size={14} />
        تقاضای جامعه
      </span>
      <span className="text-[32px] leading-tight font-extrabold text-ink">
        {num(supporters)} نفر
      </span>
      {r && r.recentSupporters.length > 0 && (
        <span className="flex items-center gap-2">
          <AvatarStack people={r.recentSupporters} size={24} />
          {others > 0 && <span className="t-caption text-ink-3">و {num(others)} نفر دیگر</span>}
        </span>
      )}
      <span className="h-px w-full bg-line" />
      {data.rights.canRequest ? (
        <>
          <p className="t-caption text-ink-3">
            {data.counts.published > 0
              ? 'اگر نسخهٔ تازه‌ای با شیوهٔ اجرای دیگری می‌خواهید، اعلام کنید. با رسیدن به حد نصاب، فرایند نسخهٔ جدید آغاز می‌شود.'
              : r
                ? `تا حد نصاب ${num(r.demand.remaining)} نفر دیگر مانده است.`
                : 'نخستین نفری باشید که نسخهٔ صوتی این کتاب را درخواست می‌کند.'}
          </p>
          <Button
            variant={r?.viewerSupports ? 'ghost' : 'secondary'}
            icon={r?.viewerSupports ? Check : undefined}
            className="w-full"
            loading={support.isPending}
            disabled={r?.viewerSupports}
            onClick={() => support.support(data.book.id)}
          >
            {r?.viewerSupports ? 'درخواست شما ثبت شده است' : 'من هم نسخهٔ تازه می‌خواهم'}
          </Button>
        </>
      ) : (
        <p className="t-caption text-ink-3">
          {data.book.rightsNote ??
            (data.rights.status === RightsStatus.PENDING_REVIEW
              ? 'وضعیت حقوق نشر در حال بررسی است.'
              : 'در حال حاضر امکان درخواست نسخهٔ تازه برای این کتاب وجود ندارد.')}
        </p>
      )}
    </div>
  );
}

function EditionsSection({ data }: { data: BookPage }) {
  const [filter, setFilter] = useState<Filter>('all');
  const isPub = (e: EditionCard) => e.publicationStatus === PublicationStatus.PUBLISHED;
  const list = data.editions.filter((e) =>
    filter === 'all' ? true : filter === 'published' ? isPub(e) : !isPub(e),
  );
  const waiting = data.request?.demand.supporters ?? 0;
  return (
    <section id="sec-editions" className="flex scroll-mt-24 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="t-h2 text-ink">نسخه‌های صوتی این کتاب</h2>
        <div className="flex gap-2">
          <Chip
            label="همه"
            count={data.editions.length}
            active={filter === 'all'}
            onClick={() => setFilter('all')}
          />
          <Chip
            label="منتشرشده"
            count={data.counts.published}
            active={filter === 'published'}
            onClick={() => setFilter('published')}
          />
          <Chip
            label="در حال شکل‌گیری"
            count={data.counts.forming}
            active={filter === 'forming'}
            onClick={() => setFilter('forming')}
          />
        </div>
      </div>
      {list.length ? (
        list.map((e) => <EditionRow key={e.id} edition={e} waiting={waiting} />)
      ) : (
        <EmptyState
          icon={Headphones}
          title="نسخه‌ای در این دسته نیست"
          text="هنوز نسخهٔ صوتی‌ای با این وضعیت برای این کتاب وجود ندارد."
        />
      )}
    </section>
  );
}

function ProposalsSection({ data }: { data: BookPage }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin } = useAuth();
  const vote = useMutation({
    mutationFn: ({ p, value }: { p: Proposal; value: 'support' | 'oppose' }) =>
      p.viewerVote === value
        ? del(`/proposals/${p.id}/vote`)
        : post(`/proposals/${p.id}/vote`, { value }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['book', data.book.id] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const dir = data.direction;
  return (
    <section id="sec-proposals" className="flex scroll-mt-24 flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="t-h2 text-ink">پیشنهادهای جامعه برای شیوهٔ اجرا</h2>
          <p className="t-body text-ink-3">
            پیشنهادهای پرحمایت در شرح خلاقانهٔ نسخهٔ بعدی دیده می‌شوند.
          </p>
        </div>
        {dir?.votingOpen && (
          <Button variant="secondary" size="S" icon={Plus} href={`/directions/${dir.id}#propose`}>
            پیشنهاد تازه
          </Button>
        )}
      </div>
      {data.proposals.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {data.proposals.map((p, i) => (
            <ProposalCard
              key={p.id}
              proposal={p}
              lead={i === 0 && p.supportCount > 0}
              busy={vote.isPending}
              onVote={(value) => requireLogin() && vote.mutate({ p, value })}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Vote}
          title="هنوز پیشنهادی ثبت نشده"
          text="وقتی رأی‌گیری شیوهٔ اجرا باز شود، می‌توانید پیشنهاد خود را بنویسید."
        />
      )}
    </section>
  );
}

function CommunityPrefs({ data }: { data: BookPage }) {
  const dir = data.direction;
  return (
    <div className="flex flex-col gap-[18px] rounded-[14px] border border-line bg-surface p-6">
      <div className="flex flex-col gap-1">
        <span className="t-h3 text-ink">جامعه چه اجرایی می‌خواهد؟</span>
        <span className="t-caption text-ink-3">
          {dir
            ? `ترجیح ${num(dir.voterCount)} نفر برای نسخهٔ بعدی`
            : 'هنوز رأی‌گیری شیوهٔ اجرا آغاز نشده است'}
        </span>
      </div>
      {dir?.dimensions
        .filter((d) => d.leader)
        .map((d) => (
          <PrefBar
            key={d.key}
            label={`${d.label}: ${d.leader!.label}`}
            percent={d.leader!.percent}
            leading
          />
        ))}
      <div className="flex items-start gap-2 rounded-[10px] bg-paper p-3">
        <Scale size={16} className="mt-0.5 shrink-0 text-ink-3" />
        <p className="t-caption text-ink-3">
          این‌ها ترجیح فعلی جامعه است، نه حکم نهایی. شرح خلاقانهٔ نهایی را تیم نوا با در نظر گرفتن
          کیفیت و امکان اجرا تنظیم می‌کند.
        </p>
      </div>
      {dir && (
        <Button icon={Vote} className="w-full" href={`/directions/${dir.id}`}>
          {dir.votingOpen ? 'مشارکت در تعیین شیوهٔ اجرا' : 'مشاهدهٔ شرح خلاقانه'}
        </Button>
      )}
    </div>
  );
}

function Timeline({ data, edition }: { data: BookPage; edition: EditionCard }) {
  const at = stageIndex(edition.stage);
  const target = data.request?.milestones.find((m) => m.isTarget);
  const steps = [
    {
      label: 'تقاضا به حد نصاب رسید',
      date: target?.reachedAt && jDate(target.reachedAt),
      icon: Check,
    },
    {
      label: 'شرح خلاقانهٔ جامعه نهایی شد',
      date: data.direction?.finalizedAt && jDate(data.direction.finalizedAt),
      icon: Check,
    },
    {
      label: 'فراخوان گوینده',
      date: edition.call?.closesAt && `تا ${jDate(edition.call.closesAt)}`,
      icon: Megaphone,
    },
    {
      label: 'انتخاب گوینده',
      date: edition.call?.resultsExpectedAt && jDate(edition.call.resultsExpectedAt),
      icon: Award,
    },
    {
      label: 'تولید و انتشار',
      date: edition.productionDeadline && jDate(edition.productionDeadline),
      icon: MicVocal,
    },
  ];
  return (
    <div className="flex flex-col gap-3.5 rounded-[14px] border border-line bg-surface p-6">
      <span className="t-h4 text-ink">مسیر {edition.title}</span>
      {steps.map((s, i) => {
        const done = i < at;
        const active = i === at;
        const Icon = done ? Check : s.icon;
        return (
          <div key={s.label} className="flex items-center gap-3">
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full',
                done
                  ? 'bg-ink text-inverse'
                  : active
                    ? 'bg-accent text-inverse'
                    : 'border-[1.5px] border-line-strong bg-surface text-ink-4',
              )}
            >
              <Icon size={14} />
            </span>
            <span
              className={cn(
                'flex-1',
                active ? 't-body-strong text-ink' : done ? 't-body text-ink' : 't-body text-ink-3',
              )}
            >
              {s.label}
            </span>
            {s.date && <span className="t-caption text-ink-3">{s.date}</span>}
          </div>
        );
      })}
    </div>
  );
}

function BookSkeleton() {
  return (
    <div className="page flex flex-col gap-8 py-8">
      <div className="flex gap-8">
        <Skeleton className="h-[264px] w-[176px]" />
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
      <ListSkeleton rows={3} />
    </div>
  );
}
