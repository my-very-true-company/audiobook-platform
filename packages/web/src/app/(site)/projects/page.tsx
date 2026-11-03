'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Megaphone } from 'lucide-react';
import { BookJourneyStage, EditionStatus, NarratorCallStatus } from '@nava/domain';
import { errorMessage, get } from '@/lib/api';
import type { OpenCall, SearchResult } from '@/types/api';
import { Chip } from '@/components/ui/Controls';
import { ProjectCard } from '@/components/cards/Cards';
import { EditionRow } from '@/components/cards/EditionRow';
import { EmptyState, ErrorBanner, ListSkeleton } from '@/components/states/States';
import { num } from '@/utils/format';

type Filter = 'all' | 'casting' | 'production';

/** Forming audiobook projects — casting, selection, production */
export default function ProjectsPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['search', 'projects'],
    queryFn: () => get<SearchResult>('/search', { tab: 'projects', sort: 'new' }),
  });
  const callsQuery = useQuery({
    queryKey: ['open-calls'],
    queryFn: () => get<OpenCall[]>('/calls'),
  });

  if (isLoading) {
    return (
      <div className="page py-8">
        <ListSkeleton rows={4} />
      </div>
    );
  }
  if (error || !data)
    return (
      <div className="page py-16">
        <ErrorBanner title="بارگذاری پروژه‌ها ممکن نشد" text={error ? errorMessage(error) : undefined} onRetry={() => void refetch()} />
      </div>
    );

  const projects = data.projects;
  const casting = projects.filter((p) => p.call?.status === NarratorCallStatus.OPEN || p.stage === BookJourneyStage.CASTING_OPEN);
  const production = projects.filter((p) =>
    [EditionStatus.IN_PRODUCTION, EditionStatus.READY_FOR_PRODUCTION, EditionStatus.UNDER_REVIEW].includes(p.status),
  );
  const list = filter === 'casting' ? casting : filter === 'production' ? production : projects;

  return (
    <div className="page flex flex-col gap-8 py-8 pb-20">
      <div className="flex flex-col gap-2">
        <h1 className="text-[32px] font-extrabold text-ink">پروژه‌های در حال شکل‌گیری</h1>
        <p className="t-body text-ink-3">نسخه‌های صوتی که جامعه دربارهٔ شیوهٔ اجرا و گویندهٔ آن‌ها تصمیم می‌گیرد.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Chip label="همه" count={projects.length} active={filter === 'all'} onClick={() => setFilter('all')} />
        <Chip label="فراخوان باز" count={casting.length} active={filter === 'casting'} onClick={() => setFilter('casting')} icon={Megaphone} />
        <Chip label="در تولید" count={production.length} active={filter === 'production'} onClick={() => setFilter('production')} />
      </div>

      {data.openCall?.call && (
        <Link href={`/calls/${data.openCall.call.id}`} className="rounded-[14px] border border-accent bg-accent-tint px-5 py-4 t-body-strong text-accent">
          فراخوان ویژه: {data.openCall.book.title} — {data.openCall.title}
        </Link>
      )}

      {list.length ? (
        <div className="grid gap-5 lg:grid-cols-2">
          {list.map((e) => (
            <ProjectCard key={e.id} edition={e} />
          ))}
        </div>
      ) : (
        <EmptyState icon={Megaphone} title="پروژه‌ای در این دسته نیست" text="فیلتر دیگری را امتحان کنید یا بعداً سر بزنید." />
      )}

      {callsQuery.data && callsQuery.data.length > 0 && (
        <section className="flex flex-col gap-4 border-t border-line pt-10">
          <h2 className="t-h2 text-ink">همهٔ فراخوان‌های باز ({num(callsQuery.data.length)})</h2>
          <div className="flex flex-col gap-4">
            {callsQuery.data.map((c) =>
              c.edition ? (
                <EditionRow
                  key={c.id}
                  edition={{
                    ...c.edition,
                    call: { id: c.id, status: c.status, slots: c.slots, daysLeft: c.daysLeft, closesAt: c.closesAt, resultsExpectedAt: null },
                  }}
                />
              ) : null,
            )}
          </div>
        </section>
      )}
    </div>
  );
}
