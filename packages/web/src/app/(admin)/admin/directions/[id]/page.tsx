'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage, get, post } from '@/lib/api';
import type { DirectionView } from '@/types/api';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Field, TextInput, TextArea } from '@/components/ui/Controls';
import { AudioUploadField } from '@/components/ui/AudioUpload';
import { Sample } from '@/components/ui/Sample';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import {
  AdminCard,
  AdminPageHeader,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';
import { DIRECTION_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import { clock, num } from '@/utils/format';

export default function AdminDirectionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['direction', id],
    queryFn: () => get<DirectionView>(`/directions/${id}`),
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assetId, setAssetId] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);

  const addSample = useMutation({
    mutationFn: () =>
      post(`/admin/directions/${id}/reference-samples`, {
        title: title.trim(),
        description: description.trim() || undefined,
        assetId: assetId ?? undefined,
        durationSec: durationSec || undefined,
      }),
    onSuccess: () => {
      setTitle('');
      setDescription('');
      setAssetId(null);
      setDurationSec(0);
      void qc.invalidateQueries({ queryKey: ['direction', id] });
      toast.success('نمونهٔ مرجع اضافه شد');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <RequirePerm permission="direction.manage">
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="مدیریت جهت‌دهی"
          description="نمونه‌های مرجع و لینک به صفحهٔ عمومی رأی‌گیری."
        />

        {isLoading && <ListSkeleton rows={4} />}
        {error && (
          <ErrorBanner
            title="بارگذاری نشد"
            text={errorMessage(error)}
            onRetry={() => void refetch()}
          />
        )}

        {data && (
          <>
            <AdminCard className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <StatusBadge label={labelOf(DIRECTION_STATUS_LABEL, data.status)} />
                  <span className="t-caption text-ink-3">{num(data.voterCount)} رأی‌دهنده</span>
                </div>
                {data.closesAt && (
                  <p className="t-caption text-ink-3">پایان رأی‌گیری: {faDate(data.closesAt)}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="S" variant="secondary" href={`/directions/${data.id}`}>
                  صفحهٔ عمومی
                </Button>
                <Button size="S" variant="ghost" href={`/admin/books/${data.bookId}`}>
                  کتاب
                </Button>
                <Link href="/admin/directions" className="t-caption-strong self-center text-accent">
                  بازگشت به فهرست
                </Link>
              </div>
            </AdminCard>

            <AdminCard className="flex flex-col gap-4 p-5">
              <h2 className="t-h3 text-ink">نمونه‌های مرجع فعلی</h2>
              {data.referenceSamples.length === 0 ? (
                <p className="t-body text-ink-3">هنوز نمونه‌ای ثبت نشده.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {data.referenceSamples.map((s) =>
                    s.assetId ? (
                      <Sample
                        key={s.id}
                        sampleKey={s.id}
                        grantPath={`/playback/assets/${s.assetId}`}
                        durationSec={s.durationSec}
                        title={s.title}
                        subtitle={s.description ?? undefined}
                      />
                    ) : (
                      <div key={s.id} className="rounded-[10px] border border-line px-3 py-2">
                        <div className="t-body-strong text-ink">{s.title}</div>
                        {s.description && <div className="t-caption text-ink-3">{s.description}</div>}
                        <div className="t-caption text-ink-3">{clock(s.durationSec)}</div>
                      </div>
                    ),
                  )}
                </div>
              )}
            </AdminCard>

            <AdminCard className="flex flex-col gap-4 p-5">
              <h2 className="t-h3 text-ink">افزودن نمونهٔ مرجع</h2>
              <Field label="عنوان">
                <TextInput
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  placeholder="مثلاً: لحن پیشنهادی راوی"
                />
              </Field>
              <Field label="توضیح (اختیاری)">
                <TextArea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  maxLength={200}
                />
              </Field>
              <AudioUploadField
                purpose="reference_sample"
                contextId={id}
                label="آپلود فایل مرجع"
                onReady={(r) => {
                  setAssetId(r.assetId);
                  setDurationSec(r.durationSec);
                  toast.success('فایل مرجع آماده است');
                }}
              />
              {assetId && (
                <Sample
                  sampleKey={assetId}
                  grantPath={`/playback/assets/${assetId}`}
                  durationSec={durationSec}
                  title="پیش‌شنوایی"
                />
              )}
              <Button
                size="S"
                loading={addSample.isPending}
                disabled={title.trim().length < 2 || !assetId}
                onClick={() => addSample.mutate()}
              >
                ثبت نمونه
              </Button>
            </AdminCard>
          </>
        )}
      </div>
    </RequirePerm>
  );
}
