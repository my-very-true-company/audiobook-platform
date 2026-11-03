'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleX, Headphones, Library, LogIn, ShoppingBag } from 'lucide-react';
import { PaymentStatus } from '@nava/domain';
import { errorMessage, get } from '@/lib/api';
import type { EditionCard } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { Cover } from '@/components/ui/Cover';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorBanner, ListSkeleton } from '@/components/states/States';
import { jDate, toman } from '@/utils/format';

interface PurchaseDetail {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency?: string;
  editionId: string;
  paidAt: string | null;
  gatewayRefId: string | null;
  createdAt?: string;
  edition: EditionCard | null;
}

function PurchaseResultInner() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const qc = useQueryClient();
  const { user, isLoading: authLoading, requireLogin } = useAuth();
  const hint = search.get('status');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['purchase', id],
    queryFn: () => get<PurchaseDetail>(`/me/purchases/${id}`),
    enabled: !!user && !!id,
    refetchInterval: (q) => (q.state.data?.status === PaymentStatus.PENDING ? 2000 : false),
  });

  useEffect(() => {
    if (data?.status === PaymentStatus.PAID) {
      void qc.invalidateQueries({ queryKey: ['edition', data.editionId] });
      void qc.invalidateQueries({ queryKey: ['library'] });
      void qc.invalidateQueries({ queryKey: ['account'] });
      void qc.invalidateQueries({ queryKey: ['purchases'] });
    }
  }, [data?.status, data?.editionId, qc]);

  if (authLoading || (user && isLoading)) {
    return (
      <div className="page py-16">
        <ListSkeleton rows={3} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="page py-16">
        <EmptyState
          icon={LogIn}
          title="برای دیدن نتیجهٔ پرداخت وارد شوید"
          text="پرداخت ممکن است انجام شده باشد؛ پس از ورود وضعیت سفارش را می‌بینید."
          action={{
            label: 'ورود',
            icon: LogIn,
            href: `/login?next=${encodeURIComponent(`/purchases/${id}${hint ? `?status=${hint}` : ''}`)}`,
          }}
        />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="page py-16">
        <ErrorBanner
          title="سفارش پیدا نشد"
          text={error ? errorMessage(error) : undefined}
          onRetry={() => {
            requireLogin();
            void refetch();
          }}
        />
      </div>
    );
  }

  const paid = data.status === PaymentStatus.PAID;
  const failed =
    data.status === PaymentStatus.FAILED ||
    data.status === PaymentStatus.CANCELLED ||
    hint === 'failed';
  const edition = data.edition;

  return (
    <div className="page flex flex-col gap-8 py-12 pb-20">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 rounded-[16px] border border-line bg-surface p-8 text-center">
        <span
          className={`mx-auto flex size-14 items-center justify-center rounded-full ${
            paid ? 'bg-published-soft text-published' : failed ? 'bg-sunken text-unavailable' : 'bg-sunken text-ink-3'
          }`}
        >
          {paid ? <CheckCircle2 size={28} /> : failed ? <CircleX size={28} /> : <ShoppingBag size={28} />}
        </span>

        <div className="flex flex-col gap-2">
          <h1 className="t-h2 text-ink">
            {paid ? 'پرداخت موفق' : failed ? 'پرداخت ناموفق' : 'در انتظار تأیید پرداخت'}
          </h1>
          <p className="t-body text-ink-3">
            {paid
              ? 'دسترسی به نسخه برای شما فعال شد.'
              : failed
                ? 'مبلغی کسر نشده یا در صورت کسر، طی ساعات آینده برگشت داده می‌شود. می‌توانید دوباره تلاش کنید.'
                : 'نتیجه از درگاه در حال دریافت است…'}
          </p>
        </div>

        {edition && (
          <Link
            href={`/editions/${edition.id}`}
            className="flex items-center gap-4 rounded-[12px] bg-paper p-4 text-start hover:bg-sunken"
          >
            <Cover
              title={edition.book.title}
              author={edition.book.author}
              tone={edition.book.coverTone}
              size="S"
            />
            <span className="flex min-w-0 flex-col gap-1">
              <span className="t-body-strong text-ink">{edition.book.title}</span>
              <span className="t-caption text-ink-3">{edition.title}</span>
              <span className="t-caption text-ink-3">{toman(data.amount)}</span>
            </span>
          </Link>
        )}

        <dl className="grid gap-2 text-start t-caption text-ink-3 sm:grid-cols-2">
          <div className="rounded-[10px] bg-paper px-3 py-2">
            <dt>وضعیت</dt>
            <dd className="t-caption-strong text-ink">{statusLabel(data.status)}</dd>
          </div>
          {data.paidAt && (
            <div className="rounded-[10px] bg-paper px-3 py-2">
              <dt>زمان پرداخت</dt>
              <dd className="t-caption-strong text-ink">{jDate(data.paidAt, true)}</dd>
            </div>
          )}
          {data.gatewayRefId && (
            <div className="rounded-[10px] bg-paper px-3 py-2 sm:col-span-2">
              <dt>پیگیری درگاه</dt>
              <dd className="t-caption-strong break-all text-ink">{data.gatewayRefId}</dd>
            </div>
          )}
        </dl>

        <div className="flex flex-wrap justify-center gap-3">
          {paid && (
            <>
              <Button icon={Headphones} href={`/editions/${data.editionId}`}>
                رفتن به نسخه
              </Button>
              <Button variant="secondary" icon={Library} href="/library">
                کتابخانه
              </Button>
            </>
          )}
          {failed && (
            <>
              <Button href={`/editions/${data.editionId}`}>تلاش دوباره</Button>
              <Button variant="secondary" href="/account#purchases">
                خریدهای من
              </Button>
            </>
          )}
          {!paid && !failed && (
            <Button variant="secondary" onClick={() => void refetch()}>
              بروزرسانی وضعیت
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function statusLabel(s: PaymentStatus) {
  switch (s) {
    case PaymentStatus.PAID:
      return 'پرداخت‌شده';
    case PaymentStatus.FAILED:
      return 'ناموفق';
    case PaymentStatus.CANCELLED:
      return 'لغوشده';
    case PaymentStatus.REFUNDED:
      return 'استردادشده';
    default:
      return 'در انتظار';
  }
}

export default function PurchasePage() {
  return (
    <Suspense
      fallback={
        <div className="page py-16">
          <ListSkeleton rows={3} />
        </div>
      }
    >
      <PurchaseResultInner />
    </Suspense>
  );
}
