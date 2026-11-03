'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { EditionStatus } from '@nava/domain';
import { errorMessage, get } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import {
  EDITION_STATUS_LABEL,
  PUBLICATION_STATUS_LABEL,
  labelOf,
} from '@/components/admin/labels';
import {
  AdminPageHeader,
  AdminTable,
  AdminTableHead,
  FilterChip,
  FilterRow,
  RequirePerm,
  StatusBadge,
} from '@/components/admin/ui';
import { num, toman } from '@/utils/format';

interface EditionCard {
  id: string;
  title: string;
  status: string;
  publicationStatus: string;
  book?: { title: string; author: string };
  price?: { amount: number } | number | null;
  priceAmount?: number;
  listenerCount?: number;
  narrators?: { displayName: string }[];
}

function EditionsAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const status = params.get('status') || undefined;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-editions', status],
    queryFn: () => get<EditionCard[]>('/admin/editions', { status }),
  });

  const setStatus = (value?: string) => {
    const sp = new URLSearchParams();
    if (value) sp.set('status', value);
    router.push(`/admin/editions${sp.toString() ? `?${sp}` : ''}`);
  };

  const priceOf = (e: EditionCard) => {
    if (typeof e.priceAmount === 'number') return e.priceAmount;
    if (typeof e.price === 'number') return e.price;
    if (e.price && typeof e.price === 'object' && 'amount' in e.price) return e.price.amount;
    return 0;
  };

  return (
    <RequirePerm permission="edition.manage">
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="نسخه‌ها"
          description="مدیریت تولید، انتشار، قیمت و وضعیت نسخه‌های صوتی."
        />

        <FilterRow>
          <FilterChip label="همه" active={!status} onClick={() => setStatus()} />
          {Object.values(EditionStatus).map((s) => (
            <FilterChip
              key={s}
              label={labelOf(EDITION_STATUS_LABEL, s)}
              active={status === s}
              onClick={() => setStatus(s)}
            />
          ))}
        </FilterRow>

        {isLoading && <ListSkeleton rows={6} />}
        {error && (
          <ErrorBanner title="نسخه‌ها بارگذاری نشدند" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <AdminTable>
            <table>
              <AdminTableHead cols={['نسخه', 'تولید', 'انتشار', 'قیمت', 'شنونده', '']} />
              <tbody>
                {data.map((e) => (
                  <tr key={e.id}>
                    <td className="truncate">
                      <Link href={`/admin/editions/${e.id}`} className="t-body-strong text-ink hover:underline">
                        {e.title}
                      </Link>
                      <div className="truncate t-caption text-ink-3">
                        {e.book?.title}
                        {e.narrators?.length ? ` · ${e.narrators.map((n) => n.displayName).join('، ')}` : ''}
                      </div>
                    </td>
                    <td>
                      <StatusBadge label={labelOf(EDITION_STATUS_LABEL, e.status)} />
                    </td>
                    <td>
                      <StatusBadge
                        label={labelOf(PUBLICATION_STATUS_LABEL, e.publicationStatus)}
                        tone={e.publicationStatus === 'published' ? 'good' : 'neutral'}
                      />
                    </td>
                    <td className="truncate t-caption text-ink-2">{toman(priceOf(e))}</td>
                    <td className="t-caption text-ink-2">{num(e.listenerCount ?? 0)}</td>
                    <td>
                      <Button size="S" variant="ghost" href={`/admin/editions/${e.id}`}>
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
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <EditionsAdmin />
    </Suspense>
  );
}
