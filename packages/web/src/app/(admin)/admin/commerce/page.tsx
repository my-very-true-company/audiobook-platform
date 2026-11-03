'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PaymentStatus } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { PAYMENT_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  AdminSection,
  AdminTable,
  AdminTableHead,
  ConfirmButton,
  FilterChip,
  FilterRow,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';
import { num, toman } from '@/utils/format';

interface PurchaseRow {
  id: string;
  userId: string;
  editionId: string;
  amount: number;
  status: string;
  paidAt?: string | null;
  gateway?: string;
}

function CommerceAdmin() {
  const { can } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const status = params.get('status') || undefined;
  const [grantUserId, setGrantUserId] = useState('');
  const [grantEditionId, setGrantEditionId] = useState('');
  const [grantReason, setGrantReason] = useState('اعطای دستی توسط مدیر');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-purchases', status],
    queryFn: () => get<PurchaseRow[]>('/admin/commerce/purchases', { status }),
    enabled: can('finance.read'),
  });

  const refund = useMutation({
    mutationFn: (id: string) => post(`/admin/commerce/purchases/${id}/refund`, { reason: 'استرداد توسط مدیر' }),
    onSuccess: () => {
      toast.success('استرداد انجام شد');
      void qc.invalidateQueries({ queryKey: ['admin-purchases'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const verify = useMutation({
    mutationFn: (id: string) => post(`/admin/commerce/purchases/${id}/verify`),
    onSuccess: () => {
      toast.success('تأیید درگاه انجام شد');
      void qc.invalidateQueries({ queryKey: ['admin-purchases'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const grant = useMutation({
    mutationFn: () =>
      post('/admin/commerce/entitlements', {
        userId: grantUserId,
        editionId: grantEditionId,
        reason: grantReason,
      }),
    onSuccess: () => {
      toast.success('دسترسی اعطا شد');
      setGrantUserId('');
      setGrantEditionId('');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const setStatus = (value?: string) => {
    const sp = new URLSearchParams();
    if (value) sp.set('status', value);
    router.push(`/admin/commerce${sp.toString() ? `?${sp}` : ''}`);
  };

  return (
    <RequirePerm anyOf={['finance.read', 'entitlement.grant', 'finance.operate']}>
      <div className="flex flex-col gap-8">
        <AdminPageHeader
          title="خرید و دسترسی"
          description="تراکنش‌های خرید، استرداد، و اعطای دستی entitlement."
        />

        {can('entitlement.grant') && (
          <AdminSection title="اعطای دسترسی دستی">
            <AdminCard className="grid gap-3 p-5 sm:grid-cols-2">
              <Field label="شناسه کاربر">
                <TextInput value={grantUserId} onChange={(e) => setGrantUserId(e.target.value)} dir="ltr" />
              </Field>
              <Field label="شناسه نسخه">
                <TextInput value={grantEditionId} onChange={(e) => setGrantEditionId(e.target.value)} dir="ltr" />
              </Field>
              <Field label="دلیل" className="sm:col-span-2">
                <TextInput value={grantReason} onChange={(e) => setGrantReason(e.target.value)} />
              </Field>
              <Button
                size="S"
                loading={grant.isPending}
                disabled={!grantUserId || !grantEditionId}
                onClick={() => grant.mutate()}
              >
                اعطا
              </Button>
            </AdminCard>
          </AdminSection>
        )}

        {can('finance.read') && (
          <>
            <FilterRow>
              <FilterChip label="همه" active={!status} onClick={() => setStatus()} />
              {Object.values(PaymentStatus).map((s) => (
                <FilterChip
                  key={s}
                  label={labelOf(PAYMENT_STATUS_LABEL, s)}
                  active={status === s}
                  onClick={() => setStatus(s)}
                />
              ))}
            </FilterRow>

            {isLoading && <ListSkeleton rows={5} />}
            {error && (
              <ErrorBanner title="خریدها بارگذاری نشدند" text={errorMessage(error)} onRetry={() => void refetch()} />
            )}

            {data && (
              <AdminTable>
                <table>
                  <AdminTableHead cols={['خرید', 'مبلغ', 'وضعیت', 'تاریخ', '']} />
                  <tbody>
                    {data.map((p) => (
                      <tr key={p.id}>
                        <td className="truncate">
                          <div className="t-body-strong text-ink" dir="ltr">
                            {p.id.slice(0, 8)}
                          </div>
                          <div className="truncate t-caption text-ink-3">
                            کاربر{' '}
                            <Link href={`/admin/users/${p.userId}`} className="text-accent">
                              {p.userId.slice(0, 8)}
                            </Link>
                            {' · '}
                            <Link href={`/admin/editions/${p.editionId}`} className="text-accent">
                              نسخه
                            </Link>
                          </div>
                        </td>
                        <td className="t-body text-ink-2">{toman(p.amount)}</td>
                        <td>
                          <StatusBadge
                            label={labelOf(PAYMENT_STATUS_LABEL, p.status)}
                            tone={p.status === 'paid' ? 'good' : p.status === 'refunded' ? 'warn' : 'neutral'}
                          />
                        </td>
                        <td className="truncate t-caption text-ink-3">{faDate(p.paidAt)}</td>
                        <td>
                          <div className="inline-flex flex-wrap justify-center gap-1.5">
                            {can('finance.operate') && p.status === 'pending' && (
                              <Button size="S" variant="secondary" onClick={() => verify.mutate(p.id)}>
                                تأیید
                              </Button>
                            )}
                            {can('finance.operate') && p.status === 'paid' && (
                              <ConfirmButton
                                label="استرداد"
                                confirm="این خرید استرداد شود؟"
                                onConfirm={() => refund.mutate(p.id)}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </AdminTable>
            )}
            {data && <p className="t-caption text-ink-3">{num(data.length)} خرید (حداکثر ۲۰۰)</p>}
          </>
        )}
      </div>
    </RequirePerm>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton rows={5} />}>
      <CommerceAdmin />
    </Suspense>
  );
}
