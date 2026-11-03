'use client';

import Link from 'next/link';
import { Award, Headphones, MessageCircle, Play, ThumbsDown } from 'lucide-react';
import { EditionStatus, NarratorCallStatus, PublicationStatus } from '@nava/domain';
import type { EditionCard, Grant, Proposal, Review } from '@/types/api';
import { get } from '@/lib/api';
import { usePlayer } from '@/providers/PlayerProvider';
import { Cover } from '@/components/ui/Cover';
import { Avatar, AvatarStack } from '@/components/ui/Avatar';
import { StageBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Rating, SupportButton } from '@/components/ui/Controls';
import { Sample } from '@/components/ui/Sample';
import { ago, cn, compact, jDate, num } from '@/utils/format';

export function Tag({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('rounded bg-sunken px-2 py-0.5 t-caption text-ink-2', className)}>
      {children}
    </span>
  );
}

export function EditionRow({ edition, waiting }: { edition: EditionCard; waiting?: number }) {
  const player = usePlayer();
  const official = edition.publicationStatus === PublicationStatus.PUBLISHED;
  const forming =
    !official &&
    (edition.status === EditionStatus.SELECTION || edition.status === EditionStatus.DRAFT);
  const call = edition.call;

  const playSample = async () => {
    const eps = await get<{ id: string; number: number; title: string; listenable: boolean }[]>(
      `/editions/${edition.id}/episodes`,
    );
    const first = eps.find((e) => e.listenable);
    if (!first) return;
    void player.play({
      key: `episode:${first.id}`,
      kind: 'episode',
      title: edition.book.title,
      subtitle: `فصل ${num(first.number)}، ${edition.title}، ${edition.narrators.map((n) => n.displayName).join(' و ')}`,
      cover: {
        title: edition.book.title,
        author: edition.book.author,
        tone: edition.book.coverTone,
      },
      editionId: edition.id,
      episodeId: first.id,
      episodeNumber: first.number,
      queue: eps,
      grant: () => get<Grant>(`/playback/episodes/${first.id}`),
    });
  };

  return (
    <div className="flex gap-5 rounded-[14px] border border-line bg-surface p-5">
      <Cover
        title={edition.book.title}
        author={edition.book.author}
        tone={edition.book.coverTone}
        src={edition.book.coverUrl}
        size="S"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <Link
                href={official ? `/editions/${edition.id}` : call ? `/calls/${call.id}` : '#'}
                className="t-h3 text-ink"
              >
                {edition.title}
              </Link>
              {official && (
                <span className="inline-flex items-center gap-1 rounded-full border border-ink px-2 py-0.5 t-overline text-ink">
                  <Award size={12} />
                  نسخهٔ رسمی
                </span>
              )}
            </div>
            <p className="t-body text-ink-2">{edition.summary}</p>
          </div>
          <StageBadge stage={edition.stage} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {forming && call
            ? [
                `${num(call.slots)} جایگاه گوینده`,
                call.closesAt && `پایان فراخوان: ${jDate(call.closesAt)}`,
              ]
                .filter(Boolean)
                .map((t) => <Tag key={t as string}>{t}</Tag>)
            : edition.tags.map((t) => <Tag key={t}>{t}</Tag>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            {edition.narrators.length > 0 ? (
              <span className="flex items-center gap-2">
                <AvatarStack people={edition.narrators} size={32} />
                <span className="t-caption-strong text-ink">
                  {edition.narrators.map((n) => n.displayName).join('، ')}
                </span>
              </span>
            ) : (
              <span className="t-caption-strong text-ink">هنوز گوینده‌ای انتخاب نشده است</span>
            )}
            {official && <Rating value={edition.rating.average} count={edition.rating.count} />}
            <span className="flex items-center gap-1 t-caption text-ink-3">
              <Headphones size={14} />
              {official && edition.status === EditionStatus.COMPLETED
                ? `${compact(edition.listenerCount)} شنونده`
                : official
                  ? `${num(edition.progress.published)} از ${num(edition.progress.planned)} فصل منتشر شده`
                  : `${num(waiting ?? 0)} نفر منتظرند`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {official && (
              <Button variant="secondary" size="S" icon={Play} onClick={() => void playSample()}>
                نمونه
              </Button>
            )}
            {official ? (
              <Button size="S" href={`/editions/${edition.id}`}>
                مشاهدهٔ نسخه
              </Button>
            ) : call?.status === NarratorCallStatus.OPEN ? (
              <Button size="S" href={`/calls/${call.id}`}>
                شنیدن آزمون‌ها
              </Button>
            ) : call ? (
              <Button size="S" variant="secondary" href={`/calls/${call.id}`}>
                مشاهدهٔ پروژه
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProposalCard({
  proposal,
  lead,
  onVote,
  busy,
}: {
  proposal: Proposal;
  lead?: boolean;
  onVote?: (value: 'support' | 'oppose') => void;
  busy?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {proposal.author && (
            <Avatar initials={proposal.author.initials} seed={proposal.author.id} size={40} />
          )}
          <div className="flex flex-col">
            <span className="t-body-strong text-ink">{proposal.author?.displayName}</span>
            <span className="t-caption text-ink-3">
              {ago(proposal.createdAt)}، پیشنهاد شیوهٔ اجرا
            </span>
          </div>
        </div>
        {lead && (
          <span className="rounded bg-accent-soft px-1.5 py-px t-overline text-accent">
            بیشترین حمایت
          </span>
        )}
      </div>
      <p className="t-body-l text-ink">{proposal.description}</p>
      {proposal.sampleAssetId && (
        <Sample
          sampleKey={proposal.sampleAssetId}
          grantPath={`/playback/assets/${proposal.sampleAssetId}`}
          durationSec={0}
          title="نمونهٔ صوتی پیشنهاد"
        />
      )}
      {proposal.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {proposal.tags.map((t) => (
            <Tag key={t}>{t}</Tag>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <SupportButton
            count={proposal.supportCount}
            supported={proposal.viewerVote === 'support'}
            onClick={() => onVote?.('support')}
            disabled={busy || proposal.isMine}
          />
          <button
            type="button"
            onClick={() => onVote?.('oppose')}
            disabled={busy || proposal.isMine}
            className={cn(
              'inline-flex items-center gap-1.5 t-caption-strong disabled:opacity-60',
              proposal.viewerVote === 'oppose' ? 'text-unavailable' : 'text-ink-2',
            )}
          >
            <ThumbsDown size={16} />
            مخالفم
          </button>
        </div>
        <Link
          href={`/proposals/${proposal.id}`}
          className="flex items-center gap-1 t-caption text-ink-3"
        >
          <MessageCircle size={16} />
          {num(proposal.commentCount)} نظر
        </Link>
      </div>
    </div>
  );
}

/** Listener review (a rating with text) — always shown with its edition. */
export function ReviewRow({ review }: { review: Review }) {
  return (
    <div className="flex flex-col gap-2 border-b border-line py-5 last:border-b-0">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          {review.author && (
            <Avatar initials={review.author.initials} seed={review.author.id} size={40} />
          )}
          <div className="flex flex-col">
            <span className="t-body-strong text-ink">{review.author?.displayName}</span>
            {review.edition && (
              <span className="t-caption text-ink-3">
                دربارهٔ{' '}
                <Link
                  href={`/editions/${review.edition.id}`}
                  className="t-caption-strong text-ink-2"
                >
                  {review.edition.title}
                </Link>
              </span>
            )}
          </div>
        </div>
        <span className="flex items-center gap-3">
          <Rating value={review.score} />
          <span className="t-caption text-ink-4">{ago(review.createdAt)}</span>
        </span>
      </div>
      <p className="t-body text-ink-2">{review.review}</p>
    </div>
  );
}
