'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ProcessingJobStatus } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { JOB_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import {
  AdminPageHeader,
  AdminTable,
  AdminTableHead,
  FilterChip,
  FilterRow,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';

interface JobRow {
  id: string;
  assetId: string;
  kind: string;
  status: string;
  attempts: number;
  error?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt: string;
}

function MediaAdmin() {
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const status = params.get('status') || undefined;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-media-jobs', status],
    queryFn: () => get<JobRow[]>('/admin/media/jobs', { status }),
  });

  const retry = useMutation({
    mutationFn: (id: string) => post(`/admin/media/jobs/${id}/retry`),
    onSuccess: () => {
      toast.success('کار دوباره در صف قرار گرفت');
      void qc.invalidateQueries({ queryKey: ['admin-media-jobs'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const setStatus = (value?: string) => {
    const sp = new URLSearchParams();
    if (value) sp.set('status', value);
    router.push(`/admin/media${sp.toString() ? `?${sp}` : ''}`);
  };

  return (
    <RequirePerm permission="episode.review">
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="پردازش رسانه"
          description="کارهای ناهمگام پردازش صوت و امکان تلاش مجدد."
        />

        <FilterRow>
          <FilterChip label="همه" active={!status} onClick={() => setStatus()} />
          {Object.values(ProcessingJobStatus).map((s) => (
            <FilterChip
              key={s}
              label={labelOf(JOB_STATUS_LABEL, s)}
              active={status === s}
              onClick={() => setStatus(s)}
            />
          ))}
        </FilterRow>

        {isLoading && <ListSkeleton rows={5} />}
        {error && (
          <ErrorBanner title="کارها بارگذاری نشدند" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <AdminTable>
            <table>
              <AdminTableHead cols={['کار', 'نوع', 'وضعیت', 'تلاش', 'خطا', '']} />
              <tbody>
                {data.map((j) => (
                  <tr key={j.id}>
                    <td className="truncate">
                      <div className="t-caption text-ink" dir="ltr">
                        {j.id.slice(0, 8)}
                      </div>
                      <div className="truncate t-caption text-ink-3">{faDate(j.createdAt)}</div>
                    </td>
                    <td className="truncate t-caption text-ink-2">{j.kind}</td>
                    <td>
                      <StatusBadge
                        label={labelOf(JOB_STATUS_LABEL, j.status)}
                        tone={j.status === 'failed' ? 'bad' : j.status === 'succeeded' ? 'good' : 'warn'}
                      />
                    </td>
                    <td className="t-caption text-ink-2">{j.attempts}</td>
                    <td className="truncate t-caption text-ink-3">{j.error || '—'}</td>
                    <td>
                      {j.status === 'failed' && (
                        <Button size="S" variant="secondary" loading={retry.isPending} onClick={() => retry.mutate(j.id)}>
                          تلاش مجدد
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </AdminTable>
        )}
      </div>
    </RequirePerm>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton rows={5} />}>
      <MediaAdmin />
    </Suspense>
  );
}
