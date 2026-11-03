'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, CircleAlert, Scale, Users, Vote } from 'lucide-react';
import { DirectionStatus } from '@nava/domain';
import { del, errorMessage, get, post } from '@/lib/api';
import type { BookPage, DirectionView, Proposal } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Cover } from '@/components/ui/Cover';
import { Badge, RightsBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip, TextArea } from '@/components/ui/Controls';
import { AudioUploadField } from '@/components/ui/AudioUpload';
import { Lifecycle, PrefBar, Progress } from '@/components/ui/Progress';
import { ProposalCard } from '@/components/cards/EditionRow';
import { Sample } from '@/components/ui/Sample';
import { EmptyState, ErrorBanner, ListSkeleton, Skeleton } from '@/components/states/States';
import { cn, clock, daysUntil, num } from '@/utils/format';

type ProposalSort = 'top' | 'new';

export default function DirectionPageView() {
  const { id } = useParams<{ id: string }>();
  const {
    data: direction,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['direction', id],
    queryFn: () => get<DirectionView>(`/directions/${id}`),
  });
  const bookId = direction?.bookId;
  const { data: book, isLoading: bookLoading } = useQuery({
    queryKey: ['book', bookId],
    queryFn: () => get<BookPage>(`/books/${bookId}`),
    enabled: !!bookId,
  });
  const [sort, setSort] = useState<ProposalSort>('top');
  const { data: proposals = [], isLoading: proposalsLoading } = useQuery({
    queryKey: ['direction-proposals', id, sort],
    queryFn: () =>
      get<Proposal[]>(`/directions/${id}/proposals`, { sort: sort === 'top' ? 'top' : 'new' }),
    enabled: !!id,
  });

  if (isLoading || bookLoading) return <DirectionSkeleton />;
  if (error || !direction)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="رأی‌گیری شیوهٔ اجرا پیدا نشد"
          text={error ? errorMessage(error) : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );
  if (!book)
    return (
      <div className="page py-16">
        <ErrorBanner title="کتاب این پروژه پیدا نشد" onRetry={() => void refetch()} />
      </div>
    );

  const supporters = book.request?.demand.supporters ?? 0;
  const daysLeft = direction.closesAt && direction.votingOpen ? daysUntil(direction.closesAt) : 0;
  const lifecycleStep = direction.votingOpen
    ? 2
    : direction.status === DirectionStatus.FINALIZED
      ? 3
      : 2;

  const scrollToDimensions = () =>
    document
      .getElementById('sec-dimensions')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="flex flex-col pb-20">
      <div className="page flex items-center gap-2 pt-6 t-caption text-ink-3">
        <Link href="/search?tab=projects">پروژه‌ها</Link>
        <ChevronLeft size={14} />
        <Link href={`/books/${book.book.id}`}>{book.book.title}</Link>
        <ChevronLeft size={14} />
        <span className="text-ink">شیوهٔ اجرا</span>
      </div>

      <section className="page flex flex-col gap-8 pt-8 lg:flex-row lg:items-start">
        <Cover
          title={book.book.title}
          author={book.book.author}
          tone={book.book.coverTone}
          size="M"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge status="direction" />
            <RightsBadge status={book.rights.status} />
          </div>
          <h1 className="t-h1 text-ink">{book.book.title}</h1>
          <p className="t-body text-ink-2">{book.book.author}</p>
          <p className="t-body-l line-clamp-4 text-ink-2">{book.book.description}</p>
          <div className="flex flex-wrap gap-6">
            <Stat label="علاقه‌مند به تولید" value={num(supporters)} icon={Users} />
            <Stat label="رأی‌دهنده" value={num(direction.voterCount)} icon={Vote} />
            <Stat label="پیشنهاد" value={num(direction.proposalCount)} />
            {direction.votingOpen && direction.closesAt && (
              <Stat label="روز تا پایان رأی‌گیری" value={num(daysLeft)} />
            )}
          </div>
          <Lifecycle step={lifecycleStep} className="max-w-full overflow-x-auto" />
        </div>
      </section>

      <div className="page flex flex-col-reverse gap-8 pt-10 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-10">
          {direction.votingOpen && (
            <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <span className="t-h4 text-ink">مشارکت شما</span>
                  {direction.viewer ? (
                    <span className="t-caption text-ink-3">
                      {num(direction.viewer.participation.answered)} از{' '}
                      {num(direction.viewer.participation.total)} بُعد
                    </span>
                  ) : (
                    <span className="t-caption text-ink-3">برای ثبت رأی وارد شوید</span>
                  )}
                </div>
                {direction.viewer && (
                  <span className="t-body-strong text-ink">
                    {num(Math.round(direction.viewer.participation.percent))}٪
                  </span>
                )}
              </div>
              <Progress value={(direction.viewer?.participation.percent ?? 0) / 100} />
              {(!direction.viewer || !direction.viewer.participation.complete) && (
                <Button variant="secondary" icon={Vote} onClick={scrollToDimensions}>
                  {direction.viewer?.participation.complete ? 'بازبینی رأی‌ها' : 'ادامهٔ رأی‌گیری'}
                </Button>
              )}
            </div>
          )}

          <section id="sec-dimensions" className="flex scroll-mt-24 flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h2 className="t-h2 text-ink">ابعاد شیوهٔ اجرا</h2>
              <p className="t-body text-ink-3">
                در هر بُعد یک گزینه انتخاب کنید. ترجیح جامعه از مجموع رأی‌ها ساخته می‌شود.
              </p>
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              {direction.dimensions.map((dim) => (
                <DimensionCard key={dim.key} direction={direction} dimensionKey={dim.key} />
              ))}
            </div>
          </section>

          <ProposalsBlock
            directionId={direction.id}
            proposals={proposals}
            loading={proposalsLoading}
            sort={sort}
            onSort={setSort}
            votingOpen={direction.votingOpen}
          />
        </div>

        <aside className="flex w-full shrink-0 flex-col gap-5 lg:sticky lg:top-24 lg:w-[380px] lg:self-start lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
          <CommunityBriefSidebar direction={direction} bookTitle={book.book.title} />
        </aside>
      </div>
    </div>
  );
}

function Stat({ label, value, icon: Icon }: { label: string; value: string; icon?: typeof Users }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 t-caption text-ink-3">
        {Icon && <Icon size={14} />}
        {label}
      </span>
      <span className="text-[28px] leading-tight font-extrabold text-ink">{value}</span>
    </div>
  );
}

function DimensionCard({
  direction,
  dimensionKey,
}: {
  direction: DirectionView;
  dimensionKey: string;
}) {
  const dim = direction.dimensions.find((d) => d.key === dimensionKey)!;
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin } = useAuth();
  const myVote = direction.viewer?.votes[dimensionKey] ?? null;

  const castVote = useMutation({
    mutationFn: (optionKey: string) => {
      const merged = { ...(direction.viewer?.votes ?? {}), [dimensionKey]: optionKey };
      const votes = Object.entries(merged).map(([dimensionKey, optionKey]) => ({
        dimensionKey,
        optionKey,
      }));
      return post(`/directions/${direction.id}/votes`, { votes });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['direction', direction.id] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const clearVote = useMutation({
    mutationFn: () => del(`/directions/${direction.id}/votes/${dimensionKey}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['direction', direction.id] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const onSelect = (optionKey: string) => {
    if (!requireLogin()) return;
    if (!direction.votingOpen) return toast.error('رأی‌گیری بسته شده است');
    if (myVote === optionKey) void clearVote.mutate();
    else castVote.mutate(optionKey);
  };

  const busy = castVote.isPending || clearVote.isPending;

  return (
    <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="t-h4 text-ink">{dim.label}</span>
        {direction.votingOpen && (
          <span
            className={cn(
              'rounded-full px-2.5 py-1 t-caption-strong',
              myVote ? 'bg-published-soft text-published' : 'bg-sunken text-ink-3',
            )}
          >
            {myVote ? 'رای داده‌اید' : 'هنوز رای نداده‌اید'}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-3" role="radiogroup" aria-label={dim.label}>
        {dim.options.map((o) => {
          const selected = myVote === o.key;
          const leading = dim.leader?.key === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={busy || !direction.votingOpen}
              onClick={() => onSelect(o.key)}
              className={cn(
                'rounded-[10px] p-2 text-start transition-colors disabled:opacity-60',
                selected ? 'bg-accent-tint ring-2 ring-accent' : 'hover:bg-paper',
              )}
            >
              <PrefBar
                label={o.label}
                percent={o.percent}
                leading={leading && dim.leader !== null}
              />
            </button>
          );
        })}
      </div>
      <span className="t-caption text-ink-3">{num(dim.voters)} نفر در این بُعد رأی داده‌اند</span>
    </div>
  );
}

function CommunityBriefSidebar({
  direction,
  bookTitle,
}: {
  direction: DirectionView;
  bookTitle: string;
}) {
  const brief = direction.communityBrief.length
    ? direction.communityBrief
    : (direction.finalBrief?.items.map((i) => ({
        dimensionKey: i.dimensionKey,
        label: i.label,
        value: i.value,
        optionKeys: i.optionKeys ?? [],
        closeRace: false,
      })) ?? []);

  return (
    <div className="flex flex-col gap-5 rounded-[14px] bg-night p-6 text-night-text">
      <div className="flex flex-col gap-1">
        <span className="t-h3 text-night-text">خلاصهٔ ترجیح جامعه</span>
        <span className="t-caption text-night-muted">
          بر اساس {num(direction.voterCount)} رأی برای «{bookTitle}»
        </span>
      </div>
      {brief.length ? (
        brief.map((b) => (
          <div key={b.dimensionKey} className="flex flex-col gap-1">
            <span className="t-caption-strong text-night-muted">{b.label}</span>
            <span className="t-body-strong text-night-text">{b.value}</span>
            {b.closeRace && <span className="t-caption text-night-accent">رقابت نزدیک</span>}
          </div>
        ))
      ) : (
        <p className="t-body text-night-muted">هنوز رأی کافی برای ترجیح مشخص ثبت نشده است.</p>
      )}
      {direction.referenceSamples.length > 0 && (
        <>
          <span className="h-px w-full bg-night-raised" />
          <span className="t-h4 text-night-text">نمونه‌های مرجع</span>
          <div className="flex flex-col gap-3">
            {direction.referenceSamples.map((s) =>
              s.assetId ? (
                <Sample
                  key={s.id}
                  sampleKey={s.id}
                  grantPath={`/playback/assets/${s.assetId}`}
                  durationSec={s.durationSec}
                  title={s.title}
                  subtitle={s.description ?? undefined}
                  className="border-night-raised bg-night-surface [&_.bg-ink]:bg-night-accent"
                />
              ) : (
                <div
                  key={s.id}
                  className="flex flex-col gap-0.5 rounded-[10px] border border-night-raised bg-night-surface px-3 py-2.5"
                >
                  <span className="t-body-strong text-night-text">{s.title}</span>
                  {s.description && (
                    <span className="t-caption text-night-muted">{s.description}</span>
                  )}
                  <span className="t-caption text-night-muted">{clock(s.durationSec)}</span>
                </div>
              ),
            )}
          </div>
        </>
      )}
      <div className="flex items-start gap-2 rounded-[10px] bg-night-raised p-3">
        <Scale size={16} className="mt-0.5 shrink-0 text-night-muted" />
        <p className="t-caption text-night-muted">
          این‌ها ترجیح فعلی جامعه است، نه حکم نهایی. شرح خلاقانهٔ نهایی را تیم نوا با در نظر گرفتن
          کیفیت و امکان اجرا تنظیم می‌کند.
        </p>
      </div>
    </div>
  );
}

function ProposalsBlock({
  directionId,
  proposals,
  loading,
  sort,
  onSort,
  votingOpen,
}: {
  directionId: string;
  proposals: Proposal[];
  loading: boolean;
  sort: ProposalSort;
  onSort: (s: ProposalSort) => void;
  votingOpen: boolean;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin } = useAuth();
  const [text, setText] = useState('');
  const [sampleAssetId, setSampleAssetId] = useState<string | null>(null);
  const [sampleDuration, setSampleDuration] = useState(0);

  const submit = useMutation({
    mutationFn: () =>
      post<Proposal>(`/directions/${directionId}/proposals`, {
        description: text.trim(),
        sampleAssetId: sampleAssetId ?? undefined,
      }),
    onSuccess: () => {
      setText('');
      setSampleAssetId(null);
      setSampleDuration(0);
      void qc.invalidateQueries({ queryKey: ['direction-proposals', directionId] });
      void qc.invalidateQueries({ queryKey: ['direction', directionId] });
      toast.success('پیشنهاد شما ثبت شد');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const vote = useMutation({
    mutationFn: ({ p, value }: { p: Proposal; value: 'support' | 'oppose' }) =>
      p.viewerVote === value
        ? del(`/proposals/${p.id}/vote`)
        : post(`/proposals/${p.id}/vote`, { value }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['direction-proposals', directionId] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <section id="propose" className="flex scroll-mt-24 flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="t-h2 text-ink">پیشنهادهای جامعه</h2>
          <p className="t-body text-ink-3">پیشنهادهای پرحمایت در شرح خلاقانهٔ نسخه دیده می‌شوند.</p>
        </div>
        <div className="flex gap-2">
          <Chip label="محبوب‌ترین" active={sort === 'top'} onClick={() => onSort('top')} />
          <Chip label="تازه‌ترین" active={sort === 'new'} onClick={() => onSort('new')} />
        </div>
      </div>

      {votingOpen && (
        <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5">
          <label className="flex flex-col gap-2">
            <span className="t-body-strong text-ink">پیشنهاد خودتان</span>
            <TextArea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="مثلاً: «صدای راوی زنی میان‌سال با لهجهٔ ملایم؛ موسیقی فقط در آغاز فصل‌ها.»"
            />
          </label>
          <div className="flex flex-col gap-2 rounded-[10px] bg-paper p-3">
            <span className="t-caption-strong text-ink">نمونهٔ صوتی (اختیاری)</span>
            <AudioUploadField
              purpose="proposal_sample"
              contextId={directionId}
              label="آپلود نمونه"
              onReady={(r) => {
                setSampleAssetId(r.assetId);
                setSampleDuration(r.durationSec);
                toast.success('نمونه آماده است');
              }}
            />
            {sampleAssetId && (
              <Sample
                sampleKey={sampleAssetId}
                grantPath={`/playback/assets/${sampleAssetId}`}
                durationSec={sampleDuration}
                title="پیش‌شنوایی نمونه"
              />
            )}
          </div>
          <Button
            loading={submit.isPending}
            disabled={text.trim().length < 20}
            onClick={() => requireLogin() && submit.mutate()}
          >
            ثبت پیشنهاد
          </Button>
          {text.trim().length > 0 && text.trim().length < 20 && (
            <span className="flex items-center gap-1.5 t-caption text-unavailable">
              <CircleAlert size={14} />
              پیشنهاد باید دست‌کم ۲۰ نویسه باشد
            </span>
          )}
        </div>
      )}

      {loading ? (
        <ListSkeleton rows={2} />
      ) : proposals.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {proposals.map((p, i) => (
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
          text="اولین نفری باشید که دیدگاه خود را دربارهٔ شیوهٔ اجرا می‌نویسد."
        />
      )}
    </section>
  );
}

function DirectionSkeleton() {
  return (
    <div className="page flex flex-col gap-8 py-8">
      <Skeleton className="h-4 w-64" />
      <div className="flex gap-6">
        <Skeleton className="h-[198px] w-[132px]" />
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
      <ListSkeleton rows={4} />
    </div>
  );
}
