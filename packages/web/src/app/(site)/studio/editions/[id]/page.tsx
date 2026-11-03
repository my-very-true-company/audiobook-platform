'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Loader2, MicVocal, Upload } from 'lucide-react';
import { EpisodeStatus } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import type { ProductionDashboard } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Cover } from '@/components/ui/Cover';
import { StageBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field, TextArea } from '@/components/ui/Controls';
import { Progress } from '@/components/ui/Progress';
import { EmptyState, ErrorBanner, ListSkeleton } from '@/components/states/States';
import { duration, jDate, num, percent } from '@/utils/format';

const EP_LABEL: Partial<Record<EpisodeStatus, string>> = {
  [EpisodeStatus.NOT_STARTED]: 'آغاز نشده',
  [EpisodeStatus.UPLOADED]: 'آپلود شد',
  [EpisodeStatus.PROCESSING]: 'در حال پردازش',
  [EpisodeStatus.PROCESSING_FAILED]: 'خطای پردازش',
  [EpisodeStatus.PROCESSED]: 'آمادهٔ ارسال',
  [EpisodeStatus.READY_FOR_REVIEW]: 'در صف بازبینی',
  [EpisodeStatus.REVISION_REQUIRED]: 'نیاز به اصلاح',
  [EpisodeStatus.APPROVED]: 'تأیید شد',
  [EpisodeStatus.PUBLISHED]: 'منتشر شد',
  [EpisodeStatus.REJECTED]: 'رد شد',
};

export default function StudioEditionPage() {
  const { id } = useParams<{ id: string }>();
  const { requireLogin } = useAuth();
  useEffect(() => {
    requireLogin();
  }, [requireLogin]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['studio-edition', id],
    queryFn: () => get<ProductionDashboard>(`/studio/editions/${id}`),
  });

  if (isLoading) return <DashSkeleton />;
  if (error || !data)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="داشبورد تولید پیدا نشد"
          text={error ? errorMessage(error) : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );

  const e = data.edition;
  const planned = data.progress.total || data.episodes.length;

  return (
    <div className="page flex flex-col gap-10 py-8 pb-20">
      <div className="flex items-center gap-2 t-caption text-ink-3">
        <Link href="/studio">استودیو</Link>
        <ChevronLeft size={14} />
        <span className="text-ink">{e.title}</span>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        <Cover title={e.book.title} author={e.book.author} tone={e.book.coverTone} size="M" />
        <div className="flex flex-1 flex-col gap-3">
          <StageBadge stage={e.stage} className="self-start" />
          <h1 className="t-h2 text-ink">{e.book.title}</h1>
          <span className="t-body text-ink-3">{e.title}</span>
          <div className="flex flex-col gap-2">
            <span className="t-caption text-ink-3">
              {num(data.progress.published)} از {num(planned)} فصل ·{' '}
              {percent(data.progress.percentPublished)}
            </span>
            <Progress value={data.progress.percentPublished / 100} />
          </div>
          {data.deadline && (
            <span className="t-caption text-ink-3">مهلت تولید: {jDate(data.deadline, true)}</span>
          )}
        </div>
      </div>

      {data.contract && (
        <div className="rounded-[14px] border border-line bg-surface p-5">
          <span className="t-h4 text-ink">قرارداد همکاری</span>
          <p className="mt-2 t-body text-ink-2">
            سهم مؤثر شما: {percent(Math.round(data.contract.myEffectiveBps / 100))} · وضعیت:{' '}
            {data.contract.status}
            {data.contract.signedAt && ` · امضا ${jDate(data.contract.signedAt)}`}
          </p>
        </div>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="t-h2 text-ink">فصل‌ها</h2>
        {data.episodes.length ? (
          <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
            {data.episodes.map((ep) => (
              <div
                key={ep.id}
                className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-b-0"
              >
                <span className="w-8 t-caption-strong text-ink-3">{num(ep.number)}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="t-body-strong text-ink">{ep.title}</span>
                  <span className="t-caption text-ink-3">
                    {EP_LABEL[ep.status] ?? ep.status}
                    {ep.durationSec > 0 && ` · ${duration(ep.durationSec)}`}
                    {ep.dueDate && ` · ${jDate(ep.dueDate)}`}
                  </span>
                </div>
                {[
                  EpisodeStatus.NOT_STARTED,
                  EpisodeStatus.PROCESSING_FAILED,
                  EpisodeStatus.PROCESSED,
                  EpisodeStatus.REVISION_REQUIRED,
                ].includes(ep.status) && (
                  <Button
                    size="S"
                    variant="secondary"
                    icon={Upload}
                    href={`/studio/episodes/${ep.id}/upload`}
                  >
                    آپلود
                  </Button>
                )}
                {ep.status === EpisodeStatus.PROCESSING && (
                  <Loader2 size={18} className="animate-spin text-ink-3" />
                )}
                {ep.status === EpisodeStatus.PUBLISHED && ep.live && (
                  <MicVocal size={18} className="text-published" />
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={MicVocal} title="فصلی برنامه‌ریزی نشده" />
        )}
      </section>

      <Messages editionId={data.edition.id} initial={data.messages} />
    </div>
  );
}

function Messages({
  editionId,
  initial,
}: {
  editionId: string;
  initial: ProductionDashboard['messages'];
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const send = useMutation({
    mutationFn: () => post(`/studio/editions/${editionId}/messages`, { body: body.trim() }),
    onSuccess: () => {
      setBody('');
      toast.success('پیام ارسال شد');
      void qc.invalidateQueries({ queryKey: ['studio-edition', editionId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
      <h2 className="t-h4 text-ink">پیام با تیم تولید</h2>
      {initial.length > 0 && (
        <div className="flex max-h-64 flex-col gap-3 overflow-y-auto">
          {initial.map((m) => (
            <div key={m.id} className="rounded-[10px] bg-paper px-3 py-2">
              <span className="t-caption-strong text-ink">
                {m.author?.displayName ?? 'تیم نوا'}
              </span>
              <p className="t-body text-ink-2">{m.body}</p>
              <span className="t-caption text-ink-4">{jDate(m.createdAt, true)}</span>
            </div>
          ))}
        </div>
      )}
      <Field label="پیام جدید">
        <TextArea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          maxLength={3000}
        />
      </Field>
      <Button
        size="S"
        disabled={!body.trim()}
        loading={send.isPending}
        onClick={() => send.mutate()}
      >
        ارسال
      </Button>
    </section>
  );
}

function DashSkeleton() {
  return (
    <div className="page py-8">
      <ListSkeleton rows={4} />
    </div>
  );
}
