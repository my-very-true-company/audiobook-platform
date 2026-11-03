'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DirectionStatus } from '@nava/domain';
import { errorMessage, get } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { DIRECTION_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  FilterChip,
  FilterRow,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';
import { num } from '@/utils/format';

interface DirectionRow {
  id: string;
  bookId: string;
  requestId: string;
  status: string;
  voterCount?: number;
  opensAt?: string | null;
  closesAt?: string | null;
  finalizedAt?: string | null;
  publicNote?: string | null;
}

function DirectionsAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get('status') || undefined;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-directions', status],
    queryFn: () => get<DirectionRow[]>('/admin/directions', { status }),
  });

  const setStatus = (value?: string) => {
    const sp = new URLSearchParams();
    if (value) sp.set('status', value);
    router.push(`/admin/directions${sp.toString() ? `?${sp}` : ''}`);
  };

  return (
    <RequirePerm permission="direction.manage">
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="جهت‌دهی جامعه"
          description="فرآیندهای رأی‌گیری دربارهٔ شیوهٔ اجرا و بریف نهایی."
        />

        <FilterRow>
          <FilterChip label="همه" active={!status} onClick={() => setStatus()} />
          {Object.values(DirectionStatus).map((s) => (
            <FilterChip
              key={s}
              label={labelOf(DIRECTION_STATUS_LABEL, s)}
              active={status === s}
              onClick={() => setStatus(s)}
            />
          ))}
        </FilterRow>

        {isLoading && <ListSkeleton rows={5} />}
        {error && (
          <ErrorBanner title="جهت‌دهی‌ها بارگذاری نشدند" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <div className="flex flex-col gap-3">
            {data.length === 0 && (
              <AdminCard className="p-8 text-center t-body text-ink-3">موردی یافت نشد.</AdminCard>
            )}
            {data.map((d) => (
              <AdminCard key={d.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="t-h3 text-ink">جهت‌دهی</span>
                    <StatusBadge label={labelOf(DIRECTION_STATUS_LABEL, d.status)} />
                  </div>
                  <p className="mt-1 t-caption text-ink-3">
                    رأی‌دهندگان: {num(d.voterCount ?? 0)}
                    {d.closesAt ? ` · پایان: ${faDate(d.closesAt)}` : ''}
                    {d.finalizedAt ? ` · نهایی: ${faDate(d.finalizedAt)}` : ''}
                  </p>
                  {d.publicNote && <p className="mt-2 t-body text-ink-2">{d.publicNote}</p>}
                </div>
                <div className="flex gap-2">
                  <Button size="S" href={`/admin/directions/${d.id}`}>
                    مدیریت / نمونه مرجع
                  </Button>
                  <Button size="S" variant="secondary" href={`/directions/${d.id}`}>
                    صفحهٔ عمومی
                  </Button>
                  <Button size="S" variant="ghost" href={`/admin/books/${d.bookId}`}>
                    کتاب
                  </Button>
                  <Link href={`/admin/requests`} className="t-caption-strong text-accent self-center">
                    درخواست
                  </Link>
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
      <DirectionsAdmin />
    </Suspense>
  );
}
