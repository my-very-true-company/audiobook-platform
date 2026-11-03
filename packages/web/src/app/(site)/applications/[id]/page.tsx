'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  CircleCheck,
  GitCompare,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  ThumbsUp,
} from 'lucide-react';
import { TechnicalCheck } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import type { ApplicationDetail, BookPage, CommentView } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Cover } from '@/components/ui/Cover';
import { Button } from '@/components/ui/Button';
import { Field, Rating, SupportButton, TextArea } from '@/components/ui/Controls';
import { Progress } from '@/components/ui/Progress';
import { Sample } from '@/components/ui/Sample';
import { Tag } from '@/components/cards/EditionRow';
import { EmptyState, ErrorBanner, ListSkeleton, Skeleton } from '@/components/states/States';
import { useSupportApplication } from '@/hooks/useActions';
import { ago, cn, num, percent } from '@/utils/format';

export default function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['application', id],
    queryFn: () => get<ApplicationDetail>(`/applications/${id}`),
  });
  const bookId = data?.edition.bookId;
  const { data: book, isLoading: bookLoading } = useQuery({
    queryKey: ['book', bookId],
    queryFn: () => get<BookPage>(`/books/${bookId}`),
    enabled: !!bookId,
  });
  const support = useSupportApplication();

  if (isLoading || bookLoading) return <AppSkeleton />;
  if (error || !data)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="این پیشنهاد پیدا نشد"
          text={error ? errorMessage(error) : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );

  const n = data.narrator;
  const prop = data.proposal;
  const callHref = `/calls/${data.call.id}`;
  const bookTitle = book?.book.title ?? data.edition.title;

  return (
    <div className="flex flex-col pb-20">
      <div className="page flex items-center gap-2 pt-6 t-caption text-ink-3">
        <Link href="/search?tab=projects">پروژه‌ها</Link>
        <ChevronLeft size={14} />
        <Link href={`/books/${data.edition.bookId}`}>{bookTitle}</Link>
        <ChevronLeft size={14} />
        <Link href={callHref}>فراخوان</Link>
        <ChevronLeft size={14} />
        <span className="text-ink">پیشنهاد گوینده</span>
      </div>

      {n && (
        <div className="page flex flex-col gap-4 pt-6 sm:flex-row sm:items-start sm:justify-between">
          <Link href={`/narrators/${n.id}`} className="flex items-center gap-4">
            <Avatar initials={n.initials} seed={n.id} size={48} />
            <span className="flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="t-h2 text-ink">{n.displayName}</span>
                {n.platformVerified && (
                  <CircleCheck size={18} className="text-direction" aria-label="تأییدشده" />
                )}
              </span>
              {n.headline && <span className="t-body text-ink-2">{n.headline}</span>}
              <span className="flex flex-wrap items-center gap-4">
                <Rating value={n.stats.ratingAverage} count={n.stats.ratingCount} />
                <span className="t-caption text-ink-3">
                  {num(n.stats.completedEditions)} نسخهٔ تکمیل‌شده
                </span>
                <span className="t-caption text-ink-3">{num(n.stats.selections)} انتخاب</span>
              </span>
            </span>
          </Link>
          <TechnicalBadge check={data.technicalCheck} />
        </div>
      )}

      <div className="page flex flex-col-reverse gap-10 pt-8 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-8">
          <section className="flex flex-col gap-3 rounded-[14px] bg-night p-5 text-night-text">
            <span className="t-h4">آزمون صدا</span>
            <Sample
              sampleKey={data.id}
              grantPath={`/playback/applications/${data.id}`}
              durationSec={data.auditionDurationSec}
              title={`آزمون ${n?.displayName ?? ''}`}
              subtitle={data.edition.title}
              className="border-night-muted bg-night-surface [&_.bg-line-strong]:bg-night-muted [&_.bg-accent]:bg-night-accent [&_.text-ink-3]:text-night-muted [&_.text-accent]:text-night-accent"
            />
            {data.auditionMarkers.length > 0 && (
              <div className="flex flex-wrap gap-2 t-caption text-night-muted">
                {data.auditionMarkers.map((m) => (
                  <span key={m.atSec} className="rounded bg-night-raised px-2 py-0.5">
                    {m.label}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="t-h2 text-ink">پیشنهاد خلاقانه</h2>
            {prop?.title && <span className="t-h3 text-ink">{prop.title}</span>}
            <p className="rounded-[10px] border-r-2 border-accent bg-paper px-3.5 py-3 t-body-l text-ink-2">
              «{data.pitch}»
            </p>
            {prop?.description && <p className="t-body text-ink-2">{prop.description}</p>}
          </section>

          {prop &&
            (Object.keys(prop.approach).length > 0 ||
              Object.keys(prop.optionChoices).length > 0) && (
              <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5">
                <h2 className="t-h4 text-ink">شیوهٔ اجرا در این پیشنهاد</h2>
                <dl className="grid gap-3 sm:grid-cols-2">
                  {Object.entries(prop.approach).map(([k, v]) => (
                    <div
                      key={`approach-${k}`}
                      className="flex flex-col gap-0.5 rounded-[10px] bg-paper px-3 py-2"
                    >
                      <dt className="t-caption text-ink-3">{k}</dt>
                      <dd className="t-body-strong text-ink">{v}</dd>
                    </div>
                  ))}
                  {Object.entries(prop.optionChoices).map(([k, v]) => (
                    <div
                      key={`choice-${k}`}
                      className="flex flex-col gap-0.5 rounded-[10px] bg-paper px-3 py-2"
                    >
                      <dt className="t-caption text-ink-3">{k}</dt>
                      <dd className="t-body-strong text-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

          <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5">
            <h2 className="t-h4 text-ink">تطابق با شرح خلاقانه</h2>
            <div className="flex items-center justify-between gap-2">
              <span className="t-body text-ink-2">
                {num(data.briefFit.matched)} از {num(data.briefFit.total)} بُعد
              </span>
              <span className="t-body-strong text-ink">
                {percent(Math.round(data.briefFit.ratio * 100))}
              </span>
            </div>
            <Progress value={data.briefFit.ratio} />
            {data.briefFit.matchedItems.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {data.briefFit.matchedItems.map((t) => (
                  <Tag key={t} className="bg-accent-soft text-accent">
                    {t}
                  </Tag>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="flex w-full shrink-0 flex-col gap-5 lg:w-[380px]">
          <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
            <span className="t-overline text-ink-3">حمایت جامعه</span>
            <span className="text-[32px] font-extrabold leading-tight text-ink">
              {num(data.supportCount)}
            </span>
            {data.supportRank != null && (
              <span className="t-caption text-ink-3">
                رتبه {num(data.supportRank)} از {num(data.competingCount)} آزمون رقابتی
              </span>
            )}
            <div className="flex flex-col gap-2">
              <SupportButton
                count={data.supportCount}
                supported={data.viewerSupported}
                disabled={support.isPending}
                onClick={() => support.toggle(data.id, data.viewerSupported, n?.displayName)}
              />
              <Button
                variant="secondary"
                size="S"
                icon={GitCompare}
                href={callHref}
                className="w-full"
              >
                مقایسه با سایر آزمون‌ها
              </Button>
            </div>
          </div>

          {data.previousWorks.length > 0 && (
            <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-6">
              <span className="t-h4 text-ink">آثار قبلی</span>
              <div className="flex flex-wrap gap-2">
                {data.previousWorks.map((e) => (
                  <Link key={e.id} href={`/editions/${e.id}`} title={e.title}>
                    <Cover title={e.book.title} tone={e.book.coverTone} size="XS" />
                  </Link>
                ))}
              </div>
            </div>
          )}

          <Comments applicationId={data.id} />
        </aside>
      </div>
    </div>
  );
}

function TechnicalBadge({ check }: { check: TechnicalCheck }) {
  if (check === TechnicalCheck.PASSED) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-selected-soft px-3 py-1.5 t-caption-strong text-selected">
        <ShieldCheck size={16} />
        کیفیت فنی تأیید شد
      </span>
    );
  }
  if (check === TechnicalCheck.FAILED) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-unavailable-soft px-3 py-1.5 t-caption-strong text-unavailable">
        <ShieldAlert size={16} />
        نیاز به بازبینی فنی
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-3 py-1.5 t-caption-strong text-ink-3">
      <ShieldCheck size={16} />
      در انتظار بررسی فنی
    </span>
  );
}

function Comments({ applicationId }: { applicationId: string }) {
  const { requireLogin } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['comments', 'application', applicationId],
    queryFn: () =>
      get<{ total: number; items: CommentView[] }>(
        `/comments/narrator_application/${applicationId}`,
      ),
  });

  const send = useMutation({
    mutationFn: () =>
      post(`/comments/narrator_application/${applicationId}`, { body: body.trim() }),
    onSuccess: () => {
      setBody('');
      toast.success('نظر شما ثبت شد');
      void qc.invalidateQueries({ queryKey: ['comments', 'application', applicationId] });
      void qc.invalidateQueries({ queryKey: ['application', applicationId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
      <h2 className="flex items-center gap-2 t-h4 text-ink">
        <MessageCircle size={18} />
        نظرها ({num(data?.total ?? 0)})
      </h2>
      <Field label="نظر شما">
        <TextArea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder="نظر دربارهٔ این آزمون..."
          maxLength={2000}
        />
      </Field>
      <Button
        size="S"
        disabled={!body.trim()}
        loading={send.isPending}
        onClick={() => requireLogin() && send.mutate()}
      >
        ثبت نظر
      </Button>
      {isLoading ? (
        <ListSkeleton rows={2} />
      ) : data?.items.length ? (
        <div className="flex max-h-[420px] flex-col gap-3 overflow-y-auto">
          {data.items.map((c) => (
            <CommentRow key={c.id} comment={c} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={MessageCircle}
          title="هنوز نظری نیست"
          text="اولین نفری باشید که دربارهٔ این پیشنهاد می‌نویسد."
        />
      )}
    </section>
  );
}

function CommentRow({ comment }: { comment: CommentView }) {
  return (
    <div className={cn('flex flex-col gap-2 border-b border-line pb-3 last:border-b-0 last:pb-0')}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {comment.author && (
            <Avatar initials={comment.author.initials} seed={comment.author.id} size={24} />
          )}
          <span className="truncate t-caption-strong text-ink">
            {comment.author?.displayName ?? 'شنونده'}
          </span>
        </div>
        <span className="shrink-0 t-caption text-ink-4">{ago(comment.createdAt)}</span>
      </div>
      <p className="t-caption text-ink-2">{comment.body}</p>
      {comment.likeCount > 0 && (
        <span className="flex items-center gap-1 t-caption text-ink-3">
          <ThumbsUp size={12} />
          {num(comment.likeCount)}
        </span>
      )}
      {comment.replies?.map((r) => (
        <div key={r.id} className="me-4 rounded-[8px] bg-paper p-2">
          <CommentRow comment={r} />
        </div>
      ))}
    </div>
  );
}

function AppSkeleton() {
  return (
    <div className="page flex flex-col gap-8 py-8">
      <Skeleton className="h-6 w-72" />
      <div className="flex gap-8">
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
        <Skeleton className="hidden h-80 w-[380px] lg:block" />
      </div>
    </div>
  );
}
