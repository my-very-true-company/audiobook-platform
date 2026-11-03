'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BookRequestStatus } from '@nava/domain';
import { errorMessage, get, patch, post } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { REQUEST_STATUS_LABEL, RIGHTS_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  ConfirmButton,
  FilterChip,
  FilterRow,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';
import { num } from '@/utils/format';

interface RequestCard {
  id: string;
  bookId: string;
  status: string;
  rightsStatus?: string;
  demand?: { supporters: number; target: number };
  supporterCount?: number;
  demandTarget?: number;
  editionId?: string | null;
  createdAt: string;
  book?: { id: string; title: string; author: string };
}

function RequestsAdmin() {
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const status = params.get('status') || undefined;
  const [targets, setTargets] = useState<Record<string, string>>({});

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-requests', status],
    queryFn: () => get<RequestCard[]>('/admin/requests', { status }),
  });

  const setTarget = useMutation({
    mutationFn: ({ id, target }: { id: string; target: number }) =>
      patch(`/admin/requests/${id}/target`, { target }),
    onSuccess: () => {
      toast.success('هدف تقاضا به‌روز شد');
      void qc.invalidateQueries({ queryKey: ['admin-requests'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const close = useMutation({
    mutationFn: (id: string) => post(`/admin/requests/${id}/close`, { reason: 'بسته شدن توسط مدیر' }),
    onSuccess: () => {
      toast.success('درخواست بسته شد');
      void qc.invalidateQueries({ queryKey: ['admin-requests'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const setStatus = (value?: string) => {
    const sp = new URLSearchParams();
    if (value) sp.set('status', value);
    router.push(`/admin/requests${sp.toString() ? `?${sp}` : ''}`);
  };

  return (
    <RequirePerm permission="request.manage">
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="درخواست‌های کتاب"
          description="مدیریت تقاضای جمعی، هدف حمایت و بستن درخواست‌ها."
        />

        <FilterRow>
          <FilterChip label="همه" active={!status} onClick={() => setStatus()} />
          {Object.values(BookRequestStatus).map((s) => (
            <FilterChip
              key={s}
              label={labelOf(REQUEST_STATUS_LABEL, s)}
              active={status === s}
              onClick={() => setStatus(s)}
            />
          ))}
        </FilterRow>

        {isLoading && <ListSkeleton rows={6} />}
        {error && (
          <ErrorBanner title="درخواست‌ها بارگذاری نشدند" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <div className="flex flex-col gap-3">
            {data.length === 0 && (
              <AdminCard className="p-8 text-center t-body text-ink-3">درخواستی یافت نشد.</AdminCard>
            )}
            {data.map((r) => {
              const supporters = r.demand?.supporters ?? r.supporterCount ?? 0;
              const target = r.demand?.target ?? r.demandTarget ?? 0;
              return (
                <AdminCard key={r.id} className="flex flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <Link href={`/books/${r.bookId}`} className="t-h3 text-ink hover:underline">
                        {r.book?.title ?? 'کتاب'}
                      </Link>
                      <p className="t-caption text-ink-3">
                        {r.book?.author} · {faDate(r.createdAt)}
                        {r.rightsStatus ? ` · حقوق: ${labelOf(RIGHTS_STATUS_LABEL, r.rightsStatus)}` : ''}
                      </p>
                    </div>
                    <StatusBadge label={labelOf(REQUEST_STATUS_LABEL, r.status)} tone="accent" />
                  </div>
                  <div className="t-body text-ink-2">
                    تقاضا: {num(supporters)} / {num(target)}
                    {supporters >= target && target > 0 && (
                      <span className="ms-2 text-accent">· به هدف رسیده</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <TextInput
                      className="w-32"
                      type="number"
                      value={targets[r.id] ?? String(target)}
                      onChange={(e) => setTargets((m) => ({ ...m, [r.id]: e.target.value }))}
                      placeholder="هدف"
                    />
                    <Button
                      size="S"
                      variant="secondary"
                      loading={setTarget.isPending}
                      onClick={() =>
                        setTarget.mutate({ id: r.id, target: Number(targets[r.id] ?? target) })
                      }
                    >
                      تنظیم هدف
                    </Button>
                    {r.status !== 'closed' && (
                      <ConfirmButton
                        label="بستن درخواست"
                        confirm="این درخواست بسته شود؟"
                        loading={close.isPending}
                        onConfirm={() => close.mutate(r.id)}
                      />
                    )}
                    <Button size="S" variant="ghost" href={`/admin/books/${r.bookId}`}>
                      کتاب
                    </Button>
                    {r.editionId && (
                      <Button size="S" variant="ghost" href={`/admin/editions/${r.editionId}`}>
                        نسخه
                      </Button>
                    )}
                  </div>
                </AdminCard>
              );
            })}
          </div>
        )}
      </div>
    </RequirePerm>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <RequestsAdmin />
    </Suspense>
  );
}
