'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Headphones, Library, LogIn, Mic, Play, Users } from 'lucide-react';
import { errorMessage, get } from '@/lib/api';
import type { EditionCard, Library as LibraryData } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { usePlayEpisode } from '@/hooks/usePlayEpisode';
import { Cover } from '@/components/ui/Cover';
import { Avatar } from '@/components/ui/Avatar';
import { StageBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Controls';
import { Progress } from '@/components/ui/Progress';
import { EditionRow } from '@/components/cards/EditionRow';
import { EmptyState, ErrorBanner, ListSkeleton } from '@/components/states/States';
import { clock, duration, num } from '@/utils/format';

type Filter = 'all' | 'listening' | 'saved' | 'purchased' | 'followed';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'همه' },
  { key: 'listening', label: 'در حال گوش دادن' },
  { key: 'saved', label: 'ذخیره‌شده' },
  { key: 'purchased', label: 'خریداری‌شده' },
  { key: 'followed', label: 'دنبال‌شده' },
];

function followHref(item: LibraryData['followed'][number]): string {
  if (item.kind === 'request') return `/books/${item.request.bookId}`;
  if (item.kind === 'edition') return `/editions/${item.edition.id}`;
  return `/narrators/${item.narrator.id}`;
}

export default function LibraryPage() {
  const { user, isLoading: authLoading } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['library'],
    queryFn: () => get<LibraryData>('/me/library'),
    enabled: !!user,
  });

  if (authLoading) {
    return (
      <div className="page py-10">
        <ListSkeleton rows={4} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="page py-14">
        <EmptyState
          icon={Library}
          title="کتابخانهٔ شخصی شما اینجاست"
          text="برای دیدن کتاب‌های در حال گوش دادن، ذخیره‌شده، خریداری‌شده و دنبال‌شده وارد شوید."
          action={{
            label: 'ورود به نوا',
            icon: LogIn,
            href: `/login?next=${encodeURIComponent('/library')}`,
          }}
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page py-10">
        <ErrorBanner
          title="کتابخانه بارگذاری نشد"
          text={errorMessage(error)}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="page flex flex-col gap-6 py-10">
        <Header counts={undefined} filter={filter} onFilter={setFilter} />
        <ListSkeleton rows={4} />
      </div>
    );
  }

  const show = (section: Filter) => filter === 'all' || filter === section;

  return (
    <div className="page flex flex-col gap-8 py-10">
      <Header counts={data.counts} filter={filter} onFilter={setFilter} />

      {show('listening') && (
        <Section
          title="ادامهٔ گوش دادن"
          empty={!data.listening.length}
          emptyText="هنوز کتابی را شروع نکرده‌اید."
        >
          <div className="flex flex-col gap-4">
            {data.listening.map((row) => (
              <ListeningCard key={row.edition.id} row={row} />
            ))}
          </div>
        </Section>
      )}

      {show('followed') && (
        <Section
          title="دنبال‌شده‌ها"
          empty={!data.followed.length}
          emptyText="کتاب، پروژه یا گوینده‌ای را دنبال نکرده‌اید."
        >
          <div className="flex flex-col gap-3">
            {data.followed.map((item) => (
              <FollowedRow
                key={
                  item.kind === 'narrator'
                    ? item.narrator.id
                    : item.kind === 'edition'
                      ? item.edition.id
                      : item.request.id
                }
                item={item}
              />
            ))}
          </div>
        </Section>
      )}

      {show('purchased') && (
        <Section
          title="خریداری‌شده"
          empty={!data.purchased.length}
          emptyText="هنوز نسخه‌ای نخریده‌اید."
        >
          <div className="flex flex-col gap-4">
            {data.purchased.map((e) => (
              <EditionRow key={e.id} edition={e} />
            ))}
          </div>
        </Section>
      )}

      {show('saved') && (
        <Section
          title="ذخیره‌شده"
          empty={!data.saved.length}
          emptyText="نسخه‌ای برای بعد ذخیره نکرده‌اید."
        >
          <div className="flex flex-wrap gap-5">
            {data.saved.map((e) => (
              <SavedCover key={e.id} edition={e} />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function Header({
  counts,
  filter,
  onFilter,
}: {
  counts: LibraryData['counts'] | undefined;
  filter: Filter;
  onFilter: (f: Filter) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="t-h1 text-ink">کتابخانهٔ من</h1>
        <p className="t-body text-ink-3">
          ادامهٔ گوش دادن، نسخه‌های خریداری‌شده، ذخیره‌ها و چیزهایی که دنبال می‌کنید.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Chip
            key={f.key}
            label={f.label}
            count={counts ? counts[f.key === 'all' ? 'all' : f.key] : undefined}
            active={filter === f.key}
            onClick={() => onFilter(f.key)}
          />
        ))}
      </div>
    </div>
  );
}

function Section({
  title,
  empty,
  emptyText,
  children,
}: {
  title: string;
  empty: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  if (empty) {
    return (
      <section className="flex flex-col gap-4">
        <span className="t-overline text-ink-3">{title}</span>
        <EmptyState icon={BookOpen} title={emptyText} className="py-8" />
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <span className="t-overline text-ink-3">{title}</span>
      {children}
    </section>
  );
}

function ListeningCard({ row }: { row: LibraryData['listening'][number] }) {
  const playEpisode = usePlayEpisode();
  const pct = row.episode.durationSec > 0 ? row.positionSec / row.episode.durationSec : 0;
  const listen = () => {
    void playEpisode(
      row.edition,
      { ...row.episode, listenable: true },
      { startAt: row.positionSec },
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-5 rounded-[14px] border border-line bg-surface p-5">
      <Link href={`/editions/${row.edition.id}`}>
        <Cover
          title={row.edition.book.title}
          author={row.edition.book.author}
          tone={row.edition.book.coverTone}
          size="S"
        />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Link href={`/editions/${row.edition.id}`} className="t-h4 text-ink">
          {row.edition.book.title}
        </Link>
        <span className="t-caption text-ink-3">
          فصل {num(row.episode.number)}، {row.episode.title} · {row.edition.title}
        </span>
        <div className="flex max-w-md flex-col gap-1">
          <div className="flex items-center justify-between t-caption">
            <span className="text-ink-3">
              {clock(row.positionSec)} از {clock(row.episode.durationSec)}
            </span>
            <span className="text-ink-3">{duration(row.remainingInEpisodeSec)} باقی‌مانده</span>
          </div>
          <Progress value={pct} />
        </div>
      </div>
      <Button icon={Play} onClick={listen}>
        ادامه
      </Button>
    </div>
  );
}

function FollowedRow({ item }: { item: LibraryData['followed'][number] }) {
  const href = followHref(item);
  if (item.kind === 'narrator') {
    const n = item.narrator;
    return (
      <Link
        href={href}
        className="flex items-center gap-4 rounded-[14px] border border-line bg-surface p-4 hover:bg-paper"
      >
        <Avatar initials={n.initials} seed={n.id} size={48} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-direction-soft px-2 py-0.5 t-caption-strong text-direction">
            <Mic size={12} />
            گوینده
          </span>
          <span className="t-body-strong text-ink">{n.displayName}</span>
          {n.headline && <span className="t-caption text-ink-3">{n.headline}</span>}
        </div>
      </Link>
    );
  }
  if (item.kind === 'edition') {
    const e = item.edition;
    return (
      <div className="flex items-center gap-4 rounded-[14px] border border-line bg-surface p-4">
        <Link href={href}>
          <Cover title={e.book.title} author={e.book.author} tone={e.book.coverTone} size="XS" />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <StageBadge stage={e.stage} className="self-start" />
          <Link href={href} className="t-body-strong text-ink">
            {e.book.title} — {e.title}
          </Link>
          <span className="t-caption text-ink-3">
            {e.narrators.map((n) => n.displayName).join('، ') || 'در حال شکل‌گیری'}
          </span>
        </div>
        <Button variant="secondary" size="S" icon={Headphones} href={href}>
          مشاهده
        </Button>
      </div>
    );
  }
  const r = item.request;
  return (
    <div className="flex items-center gap-4 rounded-[14px] border border-line bg-surface p-4">
      <Link href={href}>
        <Cover title={r.book.title} author={r.book.author} tone={r.book.coverTone} size="XS" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <StageBadge stage={r.stage} className="self-start" />
        <Link href={href} className="t-body-strong text-ink">
          {r.book.title}
        </Link>
        <span className="flex items-center gap-1.5 t-caption text-ink-3">
          <Users size={14} />
          {num(r.demand.supporters)} درخواست
          {item.viewer.directionAnswers > 0 &&
            ` · ${num(item.viewer.directionAnswers)} پاسخ در شیوهٔ اجرا`}
        </span>
      </div>
      <Button variant="ghost" size="S" href={href}>
        صفحهٔ کتاب
      </Button>
    </div>
  );
}

function SavedCover({ edition }: { edition: EditionCard }) {
  return (
    <Link href={`/editions/${edition.id}`} className="flex w-[132px] shrink-0 flex-col gap-2.5">
      <Cover
        title={edition.book.title}
        author={edition.book.author}
        tone={edition.book.coverTone}
        size="M"
      />
      <span className="t-body-strong text-ink">{edition.book.title}</span>
      <span className="t-caption text-ink-3">{edition.title}</span>
    </Link>
  );
}
