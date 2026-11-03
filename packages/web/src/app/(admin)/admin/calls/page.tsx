'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { NarratorCallStatus } from '@nava/domain';
import { errorMessage, get } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { CALL_STATUS_LABEL, labelOf } from '@/components/admin/labels';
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
import { num } from '@/utils/format';

interface CallRow {
  id: string;
  editionId: string;
  status: string;
  slots: number;
  opensAt?: string;
  closesAt?: string;
  finalizedAt?: string | null;
}

function CallsAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get('status') || undefined;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-calls', status],
    queryFn: () => get<CallRow[]>('/admin/calls', { status }),
  });

  const setStatus = (value?: string) => {
    const sp = new URLSearchParams();
    if (value) sp.set('status', value);
    router.push(`/admin/calls${sp.toString() ? `?${sp}` : ''}`);
  };

  return (
    <RequirePerm anyOf={['casting.evaluate', 'casting.finalize', 'edition.manage']}>
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="کستینگ"
          description="فراخوان‌های گویندگی، بررسی فنی، ارزیابی و انتخاب نهایی."
        />

        <FilterRow>
          <FilterChip label="همه" active={!status} onClick={() => setStatus()} />
          {Object.values(NarratorCallStatus).map((s) => (
            <FilterChip
              key={s}
              label={labelOf(CALL_STATUS_LABEL, s)}
              active={status === s}
              onClick={() => setStatus(s)}
            />
          ))}
        </FilterRow>

        {isLoading && <ListSkeleton rows={5} />}
        {error && (
          <ErrorBanner title="فراخوان‌ها بارگذاری نشدند" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <AdminTable>
            <table>
              <AdminTableHead cols={['فراخوان', 'وضعیت', 'جایگاه', 'مهلت', '']} />
              <tbody>
                {data.map((c) => (
                  <tr key={c.id}>
                    <td className="truncate">
                      <Link href={`/admin/calls/${c.id}`} className="t-body-strong text-ink hover:underline">
                        فراخوان {c.id.slice(0, 8)}
                      </Link>
                      <div className="truncate t-caption text-ink-3">
                        نسخه:{' '}
                        <Link href={`/admin/editions/${c.editionId}`} className="text-accent">
                          {c.editionId.slice(0, 8)}
                        </Link>
                      </div>
                    </td>
                    <td>
                      <StatusBadge label={labelOf(CALL_STATUS_LABEL, c.status)} tone="accent" />
                    </td>
                    <td className="t-body text-ink-2">{num(c.slots)}</td>
                    <td className="truncate t-caption text-ink-3">{faDate(c.closesAt)}</td>
                    <td>
                      <Button size="S" variant="ghost" href={`/admin/calls/${c.id}`}>
                        مدیریت
                      </Button>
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
      <CallsAdmin />
    </Suspense>
  );
}
