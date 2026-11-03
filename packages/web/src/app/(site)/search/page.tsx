'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  BookPlus,
  Check,
  FileQuestion,
  HandHeart,
  Headphones,
  Hourglass,
  Mic,
  Search,
  Star,
  Users,
  X,
} from 'lucide-react';
import { RightsStatus } from '@nava/domain';
import { get } from '@/lib/api';
import type { NarratorCard, SearchResult } from '@/types/api';
import { Cover } from '@/components/ui/Cover';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, StageBadge, type BadgeStatus } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip, Rating, SelectBox } from '@/components/ui/Controls';
import { Progress } from '@/components/ui/Progress';
import { Seats } from '@/components/cards/Cards';
import { EmptyState, ListSkeleton } from '@/components/states/States';
import { useSupportBook } from '@/hooks/useActions';
import { cn, dec, num } from '@/utils/format';

type Tab = 'all' | 'books' | 'narrators' | 'projects' | 'available' | 'requested';

const STATUS_FILTERS = [
  { key: 'has_edition', label: 'نسخهٔ صوتی دارد' },
  { key: 'in_production', label: 'در حال تولید' },
  { key: 'casting_open', label: 'فراخوان گوینده باز' },
  { key: 'awaiting_demand', label: 'در انتظار تقاضا' },
];
const GENRES = ['رمان', 'داستان کوتاه', 'ادبیات فارسی', 'کلاسیک جهان'];
const STYLES = [
  { key: 'single', label: 'تک‌گوینده' },
  { key: 'multi', label: 'چندصدایی' },
  { key: 'sound_design', label: 'با طراحی صوتی' },
];
const SORTS = [
  { key: 'demand', label: 'بیشترین تقاضا' },
  { key: 'rating', label: 'بیشترین امتیاز' },
  { key: 'new', label: 'تازه‌ترین' },
] as const;

const listParam = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);

function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get('q') ?? '';
  const tab = (params.get('tab') as Tab) || 'all';
  const status = listParam(params.get('status'));
  const genre = listParam(params.get('genre'));
  const style = listParam(params.get('style'));
  const sort = params.get('sort') ?? 'demand';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);

  const setParam = (patch: Record<string, string | string[] | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      const val = Array.isArray(v) ? v.join(',') : v;
      if (val) next.set(k, val);
      else next.delete(k);
    }
    router.replace(`/search?${next.toString()}`, { scroll: false });
  };
  const { data, isLoading } = useQuery({
    queryKey: ['search', q, tab, status, genre, style, sort],
    queryFn: () =>
      get<SearchResult>('/search', {
        q: q || undefined,
        tab,
        status: status.join(',') || undefined,
        genre: genre.join(',') || undefined,
        style: style.join(',') || undefined,
        sort,
      }),
    placeholderData: (prev) => prev,
  });

  const filtersActive = status.length + genre.length + style.length > 0;
  // screen 04: the book exists but has no audiobook edition yet
  const lonely =
    data &&
    q &&
    data.books.length === 1 &&
    data.books[0].editionCounts.published === 0 &&
    data.narrators.length === 0 &&
    data.projects.length === 0
      ? data.books[0]
      : null;

  return (
    <div className="page flex flex-col gap-8 py-8 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setParam({ q: text.trim() || null });
          }}
          className="flex items-center gap-3 rounded-[14px] border-[1.5px] border-ink bg-surface px-[18px] py-4"
        >
          <Search size={20} className="shrink-0 text-ink" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="نام کتاب، نویسنده یا گوینده"
            className="min-w-0 flex-1 bg-transparent t-body-l text-ink outline-none placeholder:text-ink-4"
            aria-label="جستجو"
          />
          {text && (
            <button
              type="button"
              aria-label="پاک کردن جستجو"
              onClick={() => {
                setText('');
                setParam({ q: null });
              }}
              className="text-ink-3"
            >
              <X size={20} />
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', 'همه'],
                ['books', 'کتاب'],
                ['narrators', 'گوینده'],
                ['projects', 'پروژه'],
                ['available', 'موجود'],
                ['requested', 'درخواست‌شده'],
              ] as const
            ).map(([k, label]) => (
              <Chip
                key={k}
                label={label}
                count={data?.counts[k]}
                active={tab === k}
                onClick={() => setParam({ tab: k === 'all' ? null : k })}
              />
            ))}
          </div>
          {data && (
            <span className="t-caption text-ink-3">
              {lonely ? `${num(1)} کتاب، بدون نسخهٔ صوتی` : `${num(data.counts[tab])} نتیجه`}
            </span>
          )}
        </div>

        {isLoading || !data ? (
          <ListSkeleton rows={4} />
        ) : lonely ? (
          <NoEdition result={lonely} q={q} suggestions={data.suggestions} />
        ) : data.counts.all === 0 ? (
          <EmptyState
            icon={FileQuestion}
            title={q ? `برای «${q}» چیزی پیدا نشد` : 'نتیجه‌ای با این فیلترها نیست'}
            text={
              q
                ? 'اگر این کتاب در فهرست نوا نیست، می‌توانید درخواست اضافه شدنش را ثبت کنید.'
                : 'فیلترها را تغییر دهید یا پاک کنید.'
            }
            action={
              q
                ? {
                    label: 'درخواست کتاب تازه',
                    icon: BookPlus,
                    href: `/request?title=${encodeURIComponent(q)}`,
                  }
                : undefined
            }
          />
        ) : (
          <Results data={data} tab={tab} />
        )}
      </div>

      <aside className="flex w-full shrink-0 flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 lg:sticky lg:top-24 lg:w-[300px] lg:self-start">
        <div className="flex items-center justify-between gap-2">
          <span className="t-label text-ink">پالایش نتایج</span>
          {filtersActive && (
            <button
              type="button"
              className="t-caption-strong text-accent"
              onClick={() => setParam({ status: null, genre: null, style: null })}
            >
              پاک کردن
            </button>
          )}
        </div>
        <SelectBox
          label="وضعیت"
          options={STATUS_FILTERS}
          values={status}
          placeholder="همه"
          onChangeMulti={(keys) => setParam({ status: keys.length ? keys : null })}
        />
        <SelectBox
          label="ژانر"
          options={GENRES.map((g) => ({ key: g, label: g }))}
          values={genre}
          placeholder="همه"
          onChangeMulti={(keys) => setParam({ genre: keys.length ? keys : null })}
        />
        <SelectBox
          label="شیوهٔ اجرا"
          options={STYLES}
          values={style}
          placeholder="همه"
          onChangeMulti={(keys) => setParam({ style: keys.length ? keys : null })}
        />
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <span className="t-caption-strong text-ink-3">مرتب‌سازی</span>
          <div className="flex flex-wrap gap-1.5">
            {SORTS.map((s) => {
              const on = sort === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setParam({ sort: s.key === 'demand' ? null : s.key })}
                  className={cn(
                    'rounded-full px-2.5 py-1 t-caption-strong transition-colors',
                    on ? 'bg-ink text-inverse' : 'bg-sunken text-ink-2 hover:bg-paper',
                  )}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}

function Results({ data, tab }: { data: SearchResult; tab: Tab }) {
  const showBooks = tab !== 'narrators' && tab !== 'projects';
  const showNarrators = tab === 'all' || tab === 'narrators';
  const showProjects = tab === 'all' || tab === 'projects';
  return (
    <div className="flex flex-col gap-6">
      {showBooks && data.books.length > 0 && (
        <section className="flex flex-col">
          <span className="t-overline text-ink-3">کتاب‌ها</span>
          {data.books.map((b) => (
            <BookResult key={b.book.id} result={b} />
          ))}
        </section>
      )}
      {showNarrators && data.narrators.length > 0 && (
        <section className="flex flex-col gap-3">
          <span className="t-overline text-ink-3">گویندگان</span>
          <div className="grid gap-4 md:grid-cols-2">
            {data.narrators.map((n) => (
              <NarratorResult key={n.id} narrator={n} />
            ))}
          </div>
        </section>
      )}
      {showProjects && data.projects.length > 0 && (
        <section className="flex flex-col gap-3">
          <span className="t-overline text-ink-3">پروژه‌ها</span>
          {data.projects.map((e) => (
            <div
              key={e.id}
              className="flex items-center gap-4 rounded-[14px] border border-line bg-surface p-4"
            >
              <Cover
                title={e.book.title}
                author={e.book.author}
                tone={e.book.coverTone}
                src={e.book.coverUrl}
                size="XS"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 t-caption-strong text-accent">
                    <Mic size={14} />
                    پروژه
                  </span>
                  <StageBadge stage={e.stage} />
                </div>
                <Link
                  href={e.call ? `/calls/${e.call.id}` : `/editions/${e.id}`}
                  className="t-body-strong text-ink"
                >
                  {e.book.title} — {e.title}
                </Link>
                {e.call && (
                  <span className="flex items-center gap-2 t-caption text-ink-3">
                    <Seats slots={e.call.slots} size={12} />
                    {num(e.call.slots)} جایگاه گوینده، {num(e.call.daysLeft)} روز تا پایان فراخوان
                  </span>
                )}
              </div>
              {e.call ? (
                <Button variant="secondary" size="S" icon={Headphones} href={`/calls/${e.call.id}`}>
                  شنیدن آزمون‌ها
                </Button>
              ) : (
                <Button variant="secondary" size="S" href={`/editions/${e.id}`}>
                  مشاهدهٔ پروژه
                </Button>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function resultBadge(r: SearchResult['books'][number]): BadgeStatus | null {
  if (r.editionCounts.published > 0)
    return r.statuses.includes('in_production') ? 'production' : 'completed';
  if (r.statuses.includes('casting_open')) return 'applications';
  if (r.statuses.includes('in_production')) return 'production';
  if (r.request) return r.request.demand.targetReached ? 'direction' : 'demand';
  return null;
}

function BookResult({ result: r }: { result: SearchResult['books'][number] }) {
  const support = useSupportBook();
  const badge = resultBadge(r);
  const pendingRights =
    r.book.rightsStatus === RightsStatus.PENDING_REVIEW ||
    r.book.rightsStatus === RightsStatus.UNKNOWN;
  return (
    <div className="flex items-center gap-5 border-b border-line py-4 last:border-b-0">
      <Link href={`/books/${r.book.id}`}>
        <Cover title={r.book.title} author={r.book.author} tone={r.book.coverTone} src={r.book.coverUrl} size="S" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 t-caption-strong text-ink-2">
            <BookOpen size={14} />
            کتاب
          </span>
          {badge && <Badge status={badge} />}
          {!badge && r.request === null && r.requestable && (
            <Badge status="requested" label="بدون نسخهٔ صوتی" />
          )}
        </div>
        <Link href={`/books/${r.book.id}`} className="t-h3 text-ink">
          {r.book.title}
        </Link>
        <span className="t-body text-ink-3">
          {r.book.author}
          {r.book.translator && `، ترجمهٔ ${r.book.translator}`}
        </span>
        {r.editionCounts.published > 0 ? (
          <span className="flex flex-wrap items-center gap-2 t-caption text-ink-3">
            {r.bestRating && <Rating value={r.bestRating.average} count={r.bestRating.count} />}
            {num(r.editionCounts.published)} نسخهٔ صوتی رسمی
            {r.editionCounts.forming > 0 &&
              ` · ${num(r.editionCounts.forming)} نسخه در حال شکل‌گیری`}
          </span>
        ) : r.request ? (
          <div className="flex w-full max-w-[360px] flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 t-caption-strong text-ink">
                <Users size={14} className="text-accent" />
                {num(r.request.demand.supporters)} نفر درخواست کرده‌اند
              </span>
              <span className="t-caption text-ink-3">
                {r.request.demand.targetReached
                  ? 'حد نصاب رسید'
                  : `تا حد نصاب: ${num(r.request.demand.remaining)} نفر`}
              </span>
            </div>
            <Progress value={r.request.demand.ratio} />
          </div>
        ) : null}
        {pendingRights && (
          <span className="flex items-center gap-1.5 t-caption-strong text-selection">
            <Hourglass size={14} />
            بررسی حقوق انتشار در جریان است
          </span>
        )}
      </div>
      {r.editionCounts.published > 0 ? (
        <Button size="S" href={`/books/${r.book.id}`}>
          مشاهدهٔ نسخه‌ها
        </Button>
      ) : r.requestable ? (
        <Button
          variant={r.request?.viewerSupports ? 'ghost' : 'secondary'}
          size="S"
          icon={r.request?.viewerSupports ? Check : HandHeart}
          disabled={r.request?.viewerSupports}
          loading={support.isPending && support.variables?.bookId === r.book.id}
          onClick={() => support.support(r.book.id)}
        >
          {r.request?.viewerSupports ? 'درخواست داده‌اید' : 'من هم می‌خواهم'}
        </Button>
      ) : null}
    </div>
  );
}

function NarratorResult({ narrator: n }: { narrator: NarratorCard }) {
  return (
    <div className="flex items-start gap-3 rounded-[14px] border border-line bg-surface p-4">
      <Avatar initials={n.initials} seed={n.id} size={48} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="t-body-strong text-ink">{n.displayName}</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-direction-soft px-2 py-0.5 t-caption-strong text-direction">
            <Mic size={12} />
            گوینده
          </span>
        </div>
        <span className="truncate t-caption text-ink-3">
          {num(n.stats.completedEditions + n.stats.publishedEditions)} کتاب
          {n.headline && `، ${n.headline}`}
        </span>
        <span className="flex items-center gap-1 t-caption-strong text-ink">
          <Star size={14} className="fill-selection text-selection" />
          {n.stats.ratingCount ? dec(n.stats.ratingAverage) : 'تازه‌وارد'}
        </span>
      </div>
      <Button
        variant="ghost"
        size="S"
        icon={ArrowLeft}
        href={`/narrators/${n.id}`}
        className="flex-row-reverse"
      >
        پروفایل
      </Button>
    </div>
  );
}

function NoEdition({
  result: r,
  q,
  suggestions,
}: {
  result: SearchResult['books'][number];
  q: string;
  suggestions: SearchResult['suggestions'];
}) {
  const support = useSupportBook();
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col items-center gap-4 rounded-[18px] border border-line bg-surface px-8 py-10 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-accent-tint text-accent">
          <BookPlus size={24} />
        </span>
        <h2 className="t-h2 text-ink">«{r.book.title}» هنوز نسخهٔ صوتی ندارد</h2>
        <p className="max-w-[520px] t-body text-ink-3">
          اما در فهرست آثار قابل‌درخواست هست. با درخواست آن، به جمع شنوندگانی می‌پیوندید که
          می‌خواهند این اثر به یک کتاب صوتی رسمی تبدیل شود.
        </p>
        <Link
          href={`/books/${r.book.id}`}
          className="flex w-full max-w-[560px] items-center gap-4 rounded-xl border border-line bg-paper p-4 text-start"
        >
          <Cover title={r.book.title} author={r.book.author} tone={r.book.coverTone} src={r.book.coverUrl} size="XS" />
          <span className="flex flex-col gap-1">
            <span className="t-body-strong text-ink">{r.book.title}</span>
            <span className="t-caption text-ink-3">{r.book.author}</span>
            {r.request && (
              <span className="flex items-center gap-1.5 t-caption-strong text-ink">
                <Users size={14} className="text-accent" />
                {num(r.request.demand.supporters)} نفر پیش از شما درخواست داده‌اند
              </span>
            )}
            {r.book.rightsStatus !== RightsStatus.LICENSED &&
              r.book.rightsStatus !== RightsStatus.PUBLIC_DOMAIN && (
                <span className="flex items-center gap-1.5 t-caption-strong text-selection">
                  <Hourglass size={14} />
                  بررسی حقوق انتشار در جریان است
                </span>
              )}
          </span>
        </Link>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {r.requestable && (
            <Button
              icon={r.request?.viewerSupports ? Check : HandHeart}
              disabled={r.request?.viewerSupports}
              loading={support.isPending}
              onClick={() => support.support(r.book.id)}
            >
              {r.request?.viewerSupports ? 'درخواست شما ثبت شده است' : 'من هم این کتاب را می‌خواهم'}
            </Button>
          )}
          <Button variant="ghost" href="/search">
            کتاب دیگری را جستجو کنید
          </Button>
        </div>
      </div>
      {suggestions.length > 0 && (
        <section className="flex flex-col gap-4">
          <span className="t-overline text-ink-3">
            {q ? 'شاید این‌ها را هم بخواهید' : 'پیشنهادها'}
          </span>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {suggestions.slice(0, 5).map((s) =>
              s.kind === 'edition' ? (
                <Link
                  key={s.edition.id}
                  href={`/editions/${s.edition.id}`}
                  className="flex flex-col gap-2"
                >
                  <Cover
                    title={s.edition.book.title}
                    author={s.edition.book.author}
                    tone={s.edition.book.coverTone}
                    src={s.edition.book.coverUrl}
                    size="M"
                  />
                  <span className="t-body-strong text-ink">{s.edition.book.title}</span>
                  <span className="t-caption text-ink-3">{s.edition.book.author}</span>
                  <span className="flex items-center gap-2 t-caption text-ink-3">
                    <Rating value={s.edition.rating.average} />
                    {num(s.edition.bookEditionCount ?? 1)} نسخهٔ صوتی
                  </span>
                </Link>
              ) : (
                <Link
                  key={s.request.id}
                  href={`/books/${s.request.bookId}`}
                  className="flex flex-col gap-2"
                >
                  <Cover
                    title={s.request.book.title}
                    author={s.request.book.author}
                    tone={s.request.book.coverTone}
                    src={s.request.book.coverUrl}
                    size="M"
                  />
                  <span className="t-body-strong text-ink">{s.request.book.title}</span>
                  <span className="t-caption text-ink-3">{s.request.book.author}</span>
                  <span className="t-caption text-ink-3">
                    {num(s.request.demand.supporters)} درخواست
                  </span>
                </Link>
              ),
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
