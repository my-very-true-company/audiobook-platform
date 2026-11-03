'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, MessageCircle, ThumbsUp } from 'lucide-react';
import { del, errorMessage, get, post } from '@/lib/api';
import type { BookPage, CommentView, Proposal } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Field, SupportButton, TextArea } from '@/components/ui/Controls';
import { ProposalCard, Tag } from '@/components/cards/EditionRow';
import { EmptyState, ErrorBanner, ListSkeleton, Skeleton } from '@/components/states/States';
import { ago, num } from '@/utils/format';

/** Creative proposal detail — community direction suggestion (not audition) */
export default function ProposalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['proposal', id],
    queryFn: () => get<Proposal>(`/proposals/${id}`),
  });
  const bookId = data?.bookId;
  const { data: book, isLoading: bookLoading } = useQuery({
    queryKey: ['book', bookId],
    queryFn: () => get<BookPage>(`/books/${bookId}`),
    enabled: !!bookId,
  });

  const vote = useMutation({
    mutationFn: (value: 'support' | 'oppose') => {
      if (!data) throw new Error('missing');
      return data.viewerVote === value ? del(`/proposals/${data.id}/vote`) : post(`/proposals/${data.id}/vote`, { value });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['proposal', id] });
      void qc.invalidateQueries({ queryKey: ['book', bookId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading || bookLoading) return <ProposalSkeleton />;
  if (error || !data)
    return (
      <div className="page py-16">
        <ErrorBanner title="این پیشنهاد پیدا نشد" text={error ? errorMessage(error) : undefined} onRetry={() => void refetch()} />
      </div>
    );

  const bookTitle = book?.book.title ?? 'کتاب';

  return (
    <div className="flex flex-col pb-20">
      <div className="page flex items-center gap-2 pt-6 t-caption text-ink-3">
        <Link href="/search?tab=projects">پروژه‌ها</Link>
        <ChevronLeft size={14} />
        <Link href={`/books/${data.bookId}`}>{bookTitle}</Link>
        <ChevronLeft size={14} />
        <Link href={`/directions/${data.directionId}`}>شیوهٔ اجرا</Link>
        <ChevronLeft size={14} />
        <span className="text-ink">پیشنهاد خلاقانه</span>
      </div>

      <div className="page flex flex-col gap-10 pt-8 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-8">
          <ProposalCard
            proposal={data}
            lead={data.includedInBrief}
            busy={vote.isPending}
            onVote={(value) => requireLogin() && vote.mutate(value)}
          />

          {(Object.keys(data.approach).length > 0 || Object.keys(data.optionChoices).length > 0) && (
            <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-6">
              <h2 className="t-h3 text-ink">جزئیات شیوهٔ اجرا</h2>
              <dl className="grid gap-3 sm:grid-cols-2">
                {Object.entries(data.approach).map(([k, v]) => (
                  <div key={`a-${k}`} className="rounded-[10px] bg-paper px-3 py-2">
                    <dt className="t-caption text-ink-3">{k}</dt>
                    <dd className="t-body-strong text-ink">{v}</dd>
                  </div>
                ))}
                {Object.entries(data.optionChoices).map(([k, v]) => (
                  <div key={`o-${k}`} className="rounded-[10px] bg-paper px-3 py-2">
                    <dt className="t-caption text-ink-3">{k}</dt>
                    <dd className="t-body-strong text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {data.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {data.tags.map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
            </div>
          )}
        </div>

        <aside className="w-full shrink-0 lg:w-[380px]">
          <ProposalComments proposalId={data.id} />
        </aside>
      </div>
    </div>
  );
}

function ProposalComments({ proposalId }: { proposalId: string }) {
  const { requireLogin } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['comments', 'proposal', proposalId],
    queryFn: () => get<{ total: number; items: CommentView[] }>(`/comments/creative_proposal/${proposalId}`),
  });

  const send = useMutation({
    mutationFn: () => post(`/comments/creative_proposal/${proposalId}`, { body: body.trim() }),
    onSuccess: () => {
      setBody('');
      toast.success('نظر ثبت شد');
      void qc.invalidateQueries({ queryKey: ['comments', 'proposal', proposalId] });
      void qc.invalidateQueries({ queryKey: ['proposal', proposalId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const like = useMutation({
    mutationFn: (commentId: string) => post(`/comments/${commentId}/like`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['comments', 'proposal', proposalId] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
      <h2 className="flex items-center gap-2 t-h4 text-ink">
        <MessageCircle size={18} />
        بحث ({num(data?.total ?? 0)})
      </h2>
      <Field label="نظر">
        <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="نظر دربارهٔ این پیشنهاد..." maxLength={2000} />
      </Field>
      <Button size="S" disabled={!body.trim()} loading={send.isPending} onClick={() => requireLogin() && send.mutate()}>
        ثبت
      </Button>
      {isLoading ? (
        <ListSkeleton rows={2} />
      ) : data?.items.length ? (
        <div className="flex max-h-[480px] flex-col gap-3 overflow-y-auto">
          {data.items.map((c) => (
            <div key={c.id} className="border-b border-line pb-3 last:border-b-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {c.author && <Avatar initials={c.author.initials} seed={c.author.id} size={32} />}
                  <span className="t-caption-strong text-ink">{c.author?.displayName}</span>
                </div>
                <span className="t-caption text-ink-4">{ago(c.createdAt)}</span>
              </div>
              <p className="mt-2 t-caption text-ink-2">{c.body}</p>
              {!c.isMine && (
                <button
                  type="button"
                  onClick={() => requireLogin() && like.mutate(c.id)}
                  className="mt-2 inline-flex items-center gap-1 t-caption text-ink-3 hover:text-ink"
                >
                  <ThumbsUp size={14} className={c.viewerLiked ? 'fill-accent text-accent' : undefined} />
                  {num(c.likeCount)}
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={MessageCircle} title="هنوز بحثی نیست" text="اولین نفری باشید که دربارهٔ این پیشنهاد می‌نویسد." />
      )}
    </section>
  );
}

function ProposalSkeleton() {
  return (
    <div className="page flex flex-col gap-8 py-8">
      <Skeleton className="h-6 w-64" />
      <Skeleton className="h-64 w-full rounded-[14px]" />
    </div>
  );
}
