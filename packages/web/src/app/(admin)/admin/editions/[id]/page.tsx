'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { errorMessage, get, patch, post } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Field, TextArea, TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import {
  EDITION_STATUS_LABEL,
  EPISODE_STATUS_LABEL,
  PUBLICATION_STATUS_LABEL,
  labelOf,
} from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  AdminSection,
  BackLink,
  ConfirmButton,
  KeyValue,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';
import { num, toman } from '@/utils/format';

interface EditionDetail {
  id: string;
  title: string;
  summary?: string | null;
  status: string;
  publicationStatus: string;
  priceAmount?: number;
  price?: { amount: number };
  purchasable?: boolean;
  freePreviewEpisodes?: number;
  book?: { id: string; title: string };
  publication?: { blockers: string[]; canPublish: boolean };
  episodes?: { id: string; number: number; title: string; status: string }[];
  history?: { dimension: string; fromStatus: string; toStatus: string; reason?: string; createdAt: string }[];
}

export default function AdminEditionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [price, setPrice] = useState('');
  const [preview, setPreview] = useState('1');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-edition', id],
    queryFn: async () => {
      const d = await get<EditionDetail>(`/admin/editions/${id}`);
      setPrice(String(d.priceAmount ?? d.price?.amount ?? 0));
      setPreview(String(d.freePreviewEpisodes ?? 1));
      return d;
    },
    enabled: !!id,
  });

  const invalidate = () => void qc.invalidateQueries({ queryKey: ['admin-edition', id] });

  const act = useMutation({
    mutationFn: (path: string) =>
      post(`/admin/editions/${id}/${path}`, reason ? { reason } : undefined),
    onSuccess: () => {
      toast.success('عملیات انجام شد');
      setReason('');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const pricing = useMutation({
    mutationFn: () =>
      patch(`/admin/editions/${id}/pricing`, {
        priceAmount: Number(price),
        freePreviewEpisodes: Number(preview),
        purchasable: true,
      }),
    onSuccess: () => {
      toast.success('قیمت‌گذاری به‌روز شد');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading) return <ListSkeleton rows={6} />;
  if (error) {
    return <ErrorBanner title="نسخه یافت نشد" text={errorMessage(error)} onRetry={() => void refetch()} />;
  }
  if (!data) return null;

  return (
    <RequirePerm permission="edition.manage">
      <div className="flex flex-col gap-8">
        <div>
          <BackLink href="/admin/editions" label="نسخه‌ها" />
          <AdminPageHeader
            title={data.title}
            description={data.book?.title}
            actions={
              <Button size="S" variant="ghost" href={`/editions/${data.id}`}>
                صفحهٔ عمومی
              </Button>
            }
          />
        </div>

        <KeyValue
          items={[
            { label: 'وضعیت تولید', value: <StatusBadge label={labelOf(EDITION_STATUS_LABEL, data.status)} /> },
            {
              label: 'وضعیت انتشار',
              value: (
                <StatusBadge
                  label={labelOf(PUBLICATION_STATUS_LABEL, data.publicationStatus)}
                  tone={data.publicationStatus === 'published' ? 'good' : 'neutral'}
                />
              ),
            },
            { label: 'قیمت', value: toman(data.priceAmount ?? data.price?.amount ?? 0) },
            { label: 'قابل خرید', value: data.purchasable ? 'بله' : 'خیر' },
          ]}
        />

        {data.publication && (
          <AdminSection title="انتشار">
            <AdminCard className="flex flex-col gap-3 p-5">
              <p className="t-body text-ink-2">
                {data.publication.canPublish
                  ? 'این نسخه شرایط انتشار را دارد.'
                  : `مسدودکننده‌ها: ${data.publication.blockers.join('، ') || '—'}`}
              </p>
              <div className="flex flex-wrap gap-2">
                <ConfirmButton
                  label="شروع تولید"
                  confirm="تولید این نسخه شروع شود؟"
                  loading={act.isPending}
                  onConfirm={() => act.mutate('start-production')}
                />
                {can('episode.publish') && (
                  <ConfirmButton
                    label="انتشار نسخه"
                    confirm="نسخه منتشر شود؟"
                    loading={act.isPending}
                    onConfirm={() => act.mutate('publish')}
                  />
                )}
                <ConfirmButton
                  label="تعلیق انتشار"
                  confirm="انتشار تعلیق شود؟"
                  loading={act.isPending}
                  onConfirm={() => act.mutate('suspend')}
                />
                <ConfirmButton label="بازگردانی" confirm="انتشار بازگردانده شود؟" onConfirm={() => act.mutate('reinstate')} />
                <ConfirmButton label="تکمیل" confirm="نسخه تکمیل شود؟" onConfirm={() => act.mutate('complete')} />
                <ConfirmButton label="بایگانی" confirm="نسخه بایگانی شود؟" onConfirm={() => act.mutate('archive')} />
              </div>
              <TextInput value={reason} onChange={(e) => setReason(e.target.value)} placeholder="دلیل (برای تعلیق/لغو/جمع‌آوری)" />
              <div className="flex gap-2">
                <ConfirmButton label="لغو نسخه" confirm="نسخه لغو شود؟" variant="dark" onConfirm={() => act.mutate('cancel')} />
                <ConfirmButton label="جمع‌آوری" confirm="نسخه از دسترس خارج شود؟" variant="dark" onConfirm={() => act.mutate('withdraw')} />
              </div>
            </AdminCard>
          </AdminSection>
        )}

        {can('pricing.manage') && (
          <AdminSection title="قیمت‌گذاری">
            <AdminCard className="flex flex-wrap items-end gap-3 p-5">
              <Field label="قیمت (ریال)">
                <TextInput value={price} onChange={(e) => setPrice(e.target.value)} dir="ltr" />
              </Field>
              <Field label="پیش‌نمایش رایگان (فصل)">
                <TextInput value={preview} onChange={(e) => setPreview(e.target.value)} dir="ltr" />
              </Field>
              <Button size="S" loading={pricing.isPending} onClick={() => pricing.mutate()}>
                ذخیره
              </Button>
            </AdminCard>
          </AdminSection>
        )}

        <AdminSection
          title="فصل‌ها"
          actions={
            can('episode.review') ? (
              <Button size="S" variant="secondary" href={`/admin/review?editionId=${data.id}`}>
                صف بازبینی
              </Button>
            ) : undefined
          }
        >
          <AdminCard>
            {(data.episodes ?? []).length === 0 ? (
              <p className="p-5 t-body text-ink-3">فصلی تعریف نشده.</p>
            ) : (
              <ul className="divide-y divide-line">
                {(data.episodes ?? []).map((ep) => (
                  <li key={ep.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <span className="t-body-strong text-ink">
                      {num(ep.number)}. {ep.title}
                    </span>
                    <StatusBadge label={labelOf(EPISODE_STATUS_LABEL, ep.status)} />
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </AdminSection>

        {(data.history ?? []).length > 0 && (
          <AdminSection title="تاریخچه">
            <AdminCard>
              <ul className="divide-y divide-line">
                {data.history!.map((h, i) => (
                  <li key={i} className="px-5 py-3">
                    <div className="t-body-strong text-ink">
                      {h.dimension}: {h.fromStatus} → {h.toStatus}
                    </div>
                    <div className="t-caption text-ink-3">
                      {h.reason || '—'} · {faDate(h.createdAt)}
                    </div>
                  </li>
                ))}
              </ul>
            </AdminCard>
          </AdminSection>
        )}

        <div className="flex gap-2">
          <Button size="S" variant="secondary" href={`/admin/calls?editionId=${data.id}`}>
            فراخوان‌ها
          </Button>
          {can('finance.read') && (
            <Button size="S" variant="secondary" href={`/admin/finance?editionId=${data.id}`}>
              مالی این نسخه
            </Button>
          )}
        </div>
      </div>
    </RequirePerm>
  );
}
