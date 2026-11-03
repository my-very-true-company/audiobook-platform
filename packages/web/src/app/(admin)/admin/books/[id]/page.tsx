'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ImageKind, RightsStatus } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Cover } from '@/components/ui/Cover';
import { Field, TextArea, TextInput } from '@/components/ui/Controls';
import { ImageUploadField } from '@/components/ui/ImageUpload';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { RIGHTS_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  AdminSection,
  BackLink,
  KeyValue,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';

interface BookDetail {
  book: {
    id: string;
    title: string;
    author: string;
    translator?: string | null;
    publisher?: string | null;
    rightsStatus: string;
    rightsNote?: string | null;
    availability: string;
    description?: string | null;
    genres?: string[];
    coverUrl?: string | null;
    coverTone?: string | null;
    coverAssetId?: string | null;
  };
  agreements: {
    id: string;
    type: string;
    status: string;
    startsAt?: string | null;
    endsAt?: string | null;
    allowsAudioProduction?: boolean;
  }[];
  history: { id: string; fromStatus: string; toStatus: string; reason: string; createdAt: string }[];
}

export default function AdminBookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [nextStatus, setNextStatus] = useState<RightsStatus>(RightsStatus.ELIGIBLE);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-book', id],
    queryFn: () => get<BookDetail>(`/admin/books/${id}`),
    enabled: !!id,
  });

  const changeRights = useMutation({
    mutationFn: () =>
      post(`/admin/books/${id}/rights`, {
        status: nextStatus,
        reason: reason || 'تغییر وضعیت حقوق توسط مدیر',
      }),
    onSuccess: () => {
      toast.success('وضعیت حقوق به‌روز شد');
      setReason('');
      void qc.invalidateQueries({ queryKey: ['admin-book', id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading) return <ListSkeleton rows={6} />;
  if (error) {
    return <ErrorBanner title="کتاب یافت نشد" text={errorMessage(error)} onRetry={() => void refetch()} />;
  }
  if (!data) return null;
  const b = data.book;

  return (
    <RequirePerm anyOf={['book.manage', 'rights.manage']}>
      <div className="flex flex-col gap-8">
        <div>
          <BackLink href="/admin/books" label="کتاب‌ها" />
          <AdminPageHeader title={b.title} description={`${b.author}${b.translator ? ` · ترجمه ${b.translator}` : ''}`} />
        </div>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AdminCard className="flex shrink-0 flex-col items-center gap-3 p-5">
            <Cover
              title={b.title}
              author={b.author}
              tone={b.coverTone}
              src={b.coverUrl}
              size="M"
            />
            {can('book.manage') && (
              <ImageUploadField
                kind={ImageKind.BOOK_COVER}
                contextId={b.id}
                label="آپلود / تعویض جلد"
                onReady={() => {
                  toast.success('جلد کتاب به‌روز شد');
                  void qc.invalidateQueries({ queryKey: ['admin-book', id] });
                }}
              />
            )}
          </AdminCard>
          <div className="min-w-0 flex-1">
          <KeyValue
            items={[
              {
                label: 'وضعیت حقوق',
                value: <StatusBadge label={labelOf(RIGHTS_STATUS_LABEL, b.rightsStatus)} tone="accent" />,
              },
              { label: 'دسترسی کاتالوگ', value: b.availability },
              { label: 'ناشر', value: b.publisher || '—' },
              { label: 'ژانر', value: (b.genres ?? []).join('، ') || '—' },
            ]}
          />
          </div>
        </div>

        {b.description && (
          <AdminCard className="p-5">
            <p className="t-body text-ink-2 whitespace-pre-wrap">{b.description}</p>
          </AdminCard>
        )}

        {can('rights.manage') && (
          <AdminSection title="تغییر وضعیت حقوق">
            <AdminCard className="flex flex-col gap-3 p-5">
              <Field label="وضعیت جدید">
                <select
                  className="w-full rounded-[8px] border border-line-strong bg-surface px-3 t-body"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as RightsStatus)}
                >
                  {Object.values(RightsStatus).map((s) => (
                    <option key={s} value={s}>
                      {labelOf(RIGHTS_STATUS_LABEL, s)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="دلیل">
                <TextArea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
              </Field>
              <Button size="S" loading={changeRights.isPending} onClick={() => changeRights.mutate()}>
                ثبت تغییر
              </Button>
            </AdminCard>
          </AdminSection>
        )}

        <AdminSection title="توافق‌های حقوقی">
          <AdminCard>
            {data.agreements.length === 0 ? (
              <p className="p-5 t-body text-ink-3">توافقی ثبت نشده.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.agreements.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <div className="t-body-strong text-ink">{a.type}</div>
                      <div className="t-caption text-ink-3">
                        {a.status}
                        {a.allowsAudioProduction ? ' · تولید صوت مجاز' : ''}
                      </div>
                    </div>
                    <div className="t-caption text-ink-3" dir="ltr">
                      {faDate(a.startsAt)} → {faDate(a.endsAt)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </AdminSection>

        <AdminSection title="تاریخچهٔ حقوق">
          <AdminCard>
            {data.history.length === 0 ? (
              <p className="p-5 t-body text-ink-3">تغییری ثبت نشده.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.history.map((h) => (
                  <li key={h.id} className="px-5 py-3">
                    <div className="t-body-strong text-ink">
                      {labelOf(RIGHTS_STATUS_LABEL, h.fromStatus)} → {labelOf(RIGHTS_STATUS_LABEL, h.toStatus)}
                    </div>
                    <div className="t-caption text-ink-3">
                      {h.reason} · {faDate(h.createdAt)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </AdminSection>
      </div>
    </RequirePerm>
  );
}
