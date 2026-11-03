'use client';

import Link from 'next/link';
import { ArrowLeft, CircleCheck, Clock, HandHeart, ShieldCheck } from 'lucide-react';
import { BookJourneyStage, EditionStatus, NarratorCallStatus } from '@nava/domain';
import type { Application, EditionCard, RequestCard } from '@/types/api';
import { Cover } from '@/components/ui/Cover';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, StageBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Progress } from '@/components/ui/Progress';
import { Rating, SupportButton } from '@/components/ui/Controls';
import { Sample } from '@/components/ui/Sample';
import { cn, jMonthYear, jDate, num } from '@/utils/format';

export function BookCard({ edition, count }: { edition: EditionCard; count?: number }) {
  return (
    <Link href={`/books/${edition.bookId}`} className="flex w-[132px] shrink-0 flex-col gap-2.5">
      <Cover
        title={edition.book.title}
        author={edition.book.author}
        tone={edition.book.coverTone}
        src={edition.book.coverUrl}
        size="M"
      />
      <div className="flex flex-col gap-0.5">
        <span className="t-body-strong text-ink">{edition.book.title}</span>
        <span className="t-caption text-ink-3">{edition.book.author}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <Rating value={edition.rating.average} />
        <span className="t-caption text-ink-3">
          {num(count ?? edition.bookEditionCount ?? 1)} نسخهٔ صوتی
        </span>
      </div>
    </Link>
  );
}

/** Seats of a narrator call: filled seats are "selected" green. */
export function Seats({
  slots,
  filled = 0,
  size = 14,
}: {
  slots: number;
  filled?: number;
  size?: number;
}) {
  return (
    <span className="flex items-center gap-1" aria-label={`${num(filled)} از ${num(slots)} جایگاه`}>
      {Array.from({ length: slots }, (_, i) => (
        <span
          key={i}
          className={cn(
            'rounded-full border-[1.5px]',
            i < filled ? 'border-selected bg-selected' : 'border-line-strong bg-surface',
          )}
          style={{ width: size, height: size }}
        />
      ))}
    </span>
  );
}

export function DemandCard({
  request,
  onSupport,
  busy,
}: {
  request: RequestCard;
  onSupport?: () => void;
  busy?: boolean;
}) {
  const d = request.demand;
  const directing = request.stage === BookJourneyStage.DIRECTION_ACTIVE;
  return (
    <div className="flex flex-1 gap-4 rounded-[14px] border border-line bg-surface p-4">
      <Link href={`/books/${request.bookId}`}>
        <Cover
          title={request.book.title}
          author={request.book.author}
          tone={request.book.coverTone}
          src={request.book.coverUrl}
          size="S"
        />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <StageBadge stage={request.stage} className="self-start" />
        <Link href={`/books/${request.bookId}`} className="flex flex-col">
          <span className="t-h4 text-ink">{request.book.title}</span>
          <span className="t-caption text-ink-3">{request.book.author}</span>
        </Link>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="t-caption-strong text-ink">
              {num(d.supporters)} نفر درخواست کرده‌اند
            </span>
            <span className="t-caption text-ink-3">
              {directing ? 'تعیین شیوهٔ اجرا' : `هدف ${num(d.target)}`}
            </span>
          </div>
          <Progress value={d.ratio} />
        </div>
        <Button
          variant="secondary"
          size="S"
          icon={request.viewerSupports ? CircleCheck : HandHeart}
          onClick={onSupport}
          loading={busy}
          disabled={request.viewerSupports}
          className="self-start"
        >
          {request.viewerSupports ? 'درخواست شما ثبت شده' : 'من هم می‌خواهم'}
        </Button>
      </div>
    </div>
  );
}

export function ProjectCard({ edition }: { edition: EditionCard }) {
  const call = edition.call;
  const producing = [
    EditionStatus.IN_PRODUCTION,
    EditionStatus.READY_FOR_PRODUCTION,
    EditionStatus.UNDER_REVIEW,
  ].includes(edition.status);
  const callOpen = call?.status === NarratorCallStatus.OPEN;
  const leftMeta = producing
    ? `${num(edition.progress.published)} از ${num(edition.progress.planned)} فصل`
    : call
      ? `${num(call.slots)} جایگاه گوینده`
      : '';
  const rightMeta = producing
    ? `${num(edition.narrators.length)} گوینده انتخاب شد`
    : call
      ? ''
      : '';
  const deadline = producing
    ? edition.productionDeadline && `پایان تولید: ${jMonthYear(edition.productionDeadline)}`
    : callOpen
      ? `${num(call!.daysLeft)} روز تا پایان فراخوان`
      : call?.resultsExpectedAt && `اعلام نتیجه: ${jDate(call.resultsExpectedAt)}`;
  const href = producing
    ? `/editions/${edition.id}`
    : call
      ? `/calls/${call.id}`
      : `/books/${edition.bookId}`;

  return (
    <div className="flex flex-1 flex-col gap-4 rounded-[14px] border border-line bg-surface p-5">
      <div className="flex gap-3.5">
        <Cover
          title={edition.book.title}
          author={edition.book.author}
          tone={edition.book.coverTone}
          src={edition.book.coverUrl}
          size="S"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <StageBadge stage={edition.stage} className="self-start" />
          <span className="t-h4 text-ink">{edition.book.title}</span>
          <span className="t-caption text-ink-3">
            {[edition.title, ...edition.tags.filter((t) => t !== edition.title)]
              .slice(0, 3)
              .join('، ')}
          </span>
        </div>
      </div>
      <hr className="border-line" />
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <Seats
            slots={producing ? Math.max(edition.narrators.length, 1) : (call?.slots ?? 0)}
            filled={producing ? edition.narrators.length : 0}
          />
          <span className="t-caption-strong text-ink">
            {producing ? rightMeta : `${num(call?.slots ?? 0)} جایگاه گوینده`}
          </span>
        </span>
        <span className="t-caption text-ink-3">{producing ? leftMeta : ''}</span>
      </div>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 t-caption text-ink-3">
          <Clock size={14} />
          {deadline}
        </span>
        <Button variant="ghost" size="S" icon={ArrowLeft} href={href}>
          مشاهدهٔ پروژه
        </Button>
      </div>
    </div>
  );
}

export function AuditionCard({
  application,
  bookTitle,
  onSupport,
  busy,
}: {
  application: Application;
  bookTitle?: string;
  onSupport?: () => void;
  busy?: boolean;
}) {
  const n = application.narrator;
  return (
    <div className="flex flex-1 flex-col gap-3.5 rounded-[14px] border border-line bg-surface p-5">
      <div className="flex items-start gap-3">
        {n && <Avatar initials={n.initials} seed={n.id} src={n.avatarUrl} size={48} />}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Link href={n ? `/narrators/${n.id}` : '#'} className="flex items-center gap-1.5">
            <span className="t-h4 text-ink">{n?.displayName}</span>
            {n?.platformVerified && <CircleCheck size={16} className="text-direction" />}
          </Link>
          <span className="flex items-center gap-2">
            <Rating value={n?.stats.ratingAverage ?? 0} />
            <span className="t-caption text-ink-3">
              {n?.isNew
                ? 'اولین پروژه در نوا'
                : `${num(n?.stats.completedEditions ?? 0)} کتاب تکمیل‌شده`}
            </span>
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-selected-soft px-2 py-0.5 t-overline text-selected">
          <ShieldCheck size={12} />
          کیفیت فنی تأیید شد
        </span>
      </div>
      {(application.proposal?.tags.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {application.proposal!.tags.slice(0, 3).map((t) => (
            <span key={t} className="rounded bg-sunken px-2 py-0.5 t-caption text-ink-2">
              {t}
            </span>
          ))}
        </div>
      )}
      <p className="rounded-[10px] border-r-2 border-accent bg-paper px-3.5 py-3 t-body text-ink-2">
        «{application.pitch}»
      </p>
      <Sample
        sampleKey={application.id}
        grantPath={`/playback/applications/${application.id}`}
        durationSec={application.auditionDurationSec}
        title={`آزمون صدای ${n?.displayName ?? ''}`}
        subtitle={bookTitle}
      />
      <div className="flex items-center justify-between">
        <SupportButton
          count={application.supportCount}
          supported={application.viewerSupported}
          onClick={onSupport}
          disabled={busy}
        />
        <Button variant="ghost" size="S" icon={ArrowLeft} href={`/applications/${application.id}`}>
          جزئیات پیشنهاد
        </Button>
      </div>
    </div>
  );
}
