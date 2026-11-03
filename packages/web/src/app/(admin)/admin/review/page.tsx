'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ReviewDecision } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { TextArea } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { EPISODE_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  FilterChip,
  FilterRow,
  RequirePerm,
  StatusBadge,
} from '@/components/admin/ui';
import { num } from '@/utils/format';

interface EpisodeRow {
  id: string;
  editionId: string;
  number: number;
  title: string;
  status: string;
}

function ReviewAdmin() {
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const params = useSearchParams();
  const mine = params.get('mine') === 'true';
  const [feedback, setFeedback] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-review-queue', mine],
    queryFn: () => get<EpisodeRow[]>('/admin/review-queue', mine ? { mine: 'true' } : undefined),
  });

  const review = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: ReviewDecision }) =>
      post(`/admin/episodes/${id}/review`, { decision, feedback: feedback || undefined }),
    onSuccess: () => {
      toast.success('نتیجهٔ بازبینی ثبت شد');
      setFeedback('');
      void qc.invalidateQueries({ queryKey: ['admin-review-queue'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const publish = useMutation({
    mutationFn: (id: string) => post(`/admin/episodes/${id}/publish`),
    onSuccess: () => {
      toast.success('فصل منتشر شد');
      void qc.invalidateQueries({ queryKey: ['admin-review-queue'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <RequirePerm anyOf={['episode.review', 'episode.publish']}>
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="بازبینی تولید"
          description="صف فصل‌های آمادهٔ بازبینی کیفیت و انتشار."
        />

        <FilterRow>
          <FilterChip
            label="همهٔ صف"
            active={!mine}
            onClick={() => {
              window.location.href = '/admin/review';
            }}
          />
          <FilterChip
            label="فقط من"
            active={mine}
            onClick={() => {
              window.location.href = '/admin/review?mine=true';
            }}
          />
        </FilterRow>

        <TextArea
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="بازخورد بازبینی (برای درخواست اصلاح / رد)"
          rows={2}
        />

        {isLoading && <ListSkeleton rows={5} />}
        {error && (
          <ErrorBanner title="صف بازبینی بارگذاری نشد" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <div className="flex flex-col gap-3">
            {data.length === 0 && (
              <AdminCard className="p-8 text-center t-body text-ink-3">فصلی در صف نیست.</AdminCard>
            )}
            {data.map((ep) => (
              <AdminCard key={ep.id} className="flex flex-col gap-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="t-h3 text-ink">
                      فصل {num(ep.number)} — {ep.title}
                    </div>
                    <Button size="S" variant="ghost" href={`/admin/editions/${ep.editionId}`} className="mt-1 px-0">
                      نسخه
                    </Button>
                  </div>
                  <StatusBadge label={labelOf(EPISODE_STATUS_LABEL, ep.status)} tone="warn" />
                </div>
                <div className="flex flex-wrap gap-2">
                  {can('episode.review') && (
                    <>
                      <Button
                        size="S"
                        loading={review.isPending}
                        onClick={() => review.mutate({ id: ep.id, decision: ReviewDecision.APPROVE })}
                      >
                        تأیید
                      </Button>
                      <Button
                        size="S"
                        variant="secondary"
                        onClick={() =>
                          review.mutate({ id: ep.id, decision: ReviewDecision.REQUEST_REVISION })
                        }
                      >
                        درخواست اصلاح
                      </Button>
                      <Button
                        size="S"
                        variant="dark"
                        onClick={() => review.mutate({ id: ep.id, decision: ReviewDecision.REJECT })}
                      >
                        رد
                      </Button>
                    </>
                  )}
                  {can('episode.publish') && (
                    <Button size="S" variant="secondary" onClick={() => publish.mutate(ep.id)}>
                      انتشار فصل
                    </Button>
                  )}
                </div>
              </AdminCard>
            ))}
          </div>
        )}
      </div>
    </RequirePerm>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton rows={5} />}>
      <ReviewAdmin />
    </Suspense>
  );
}
