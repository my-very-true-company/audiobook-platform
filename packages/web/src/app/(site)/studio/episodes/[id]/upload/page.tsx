'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Loader2, Upload } from 'lucide-react';
import { EpisodeStatus, PRODUCTION_MASTER_REQUIREMENTS } from '@nava/domain';
import { errorMessage, get, patch, post } from '@/lib/api';
import type { UploadContext } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useChunkedUpload } from '@/hooks/useChunkedUpload';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Controls';
import { Progress } from '@/components/ui/Progress';
import { EmptyState, ErrorBanner, ListSkeleton } from '@/components/states/States';
import { num, percent } from '@/utils/format';

export default function EpisodeUploadPage() {
  const { id } = useParams<{ id: string }>();
  const { requireLogin } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const { phase, progress, upload } = useChunkedUpload();

  useEffect(() => {
    requireLogin();
  }, [requireLogin]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['upload-context', id],
    queryFn: () => get<UploadContext>(`/studio/episodes/${id}/upload`),
  });

  useEffect(() => {
    if (data?.episode.title) setTitle(data.episode.title);
  }, [data]);

  const saveMeta = useMutation({
    mutationFn: () => patch(`/studio/episodes/${id}`, { title: title.trim() }),
    onSuccess: () => toast.success('اطلاعات فصل ذخیره شد'),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submitReview = useMutation({
    mutationFn: () => post(`/studio/episodes/${id}/submit`),
    onSuccess: () => {
      toast.success('فصل برای بازبینی ارسال شد');
      void qc.invalidateQueries({ queryKey: ['upload-context', id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const uploadFile = async (file: File) => {
    if (!data) return;
    try {
      await upload({
        purpose: 'episode',
        file,
        contextId: id,
        resume: data.resumableUpload,
        waitUntilReady: true,
      });
      toast.success('فایل پردازش شد و آمادهٔ ارسال است');
      void qc.invalidateQueries({ queryKey: ['upload-context', id] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  if (isLoading) {
    return (
      <div className="page py-8">
        <ListSkeleton rows={4} />
      </div>
    );
  }
  if (error || !data)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="صفحهٔ آپلود در دسترس نیست"
          text={error ? errorMessage(error) : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );

  const req = data.requirements ?? PRODUCTION_MASTER_REQUIREMENTS;
  const ep = data.episode;
  const canSubmit = [EpisodeStatus.PROCESSED, EpisodeStatus.REVISION_REQUIRED].includes(ep.status);
  const busy = phase === 'uploading' || phase === 'processing';

  return (
    <div className="page flex flex-col gap-8 py-8 pb-20">
      <div className="flex items-center gap-2 t-caption text-ink-3">
        <Link href={`/studio/editions/${data.edition.id}`}>{data.edition.book.title}</Link>
        <ChevronLeft size={14} />
        <span className="text-ink">آپلود فصل {num(ep.number)}</span>
      </div>

      <div className="flex flex-col gap-2">
        <h1 className="t-h2 text-ink">{ep.title}</h1>
        <p className="t-body text-ink-3">نسخه: {data.edition.title}</p>
      </div>

      <div className="rounded-[14px] border border-line bg-surface p-5">
        <span className="t-h4 text-ink">الزامات فایل</span>
        <ul className="mt-3 list-inside list-disc t-body text-ink-2">
          <li>فرمت: {req.formats.join('، ')}</li>
          <li>حداقل نرخ نمونه‌برداری: {num(req.minSampleRate)} Hz</li>
          <li>حداکثر حجم: {num(Math.round(req.maxBytes / 1024 / 1024))} مگابایت</li>
        </ul>
      </div>

      {data.resumableUpload && (
        <div className="rounded-[10px] bg-paper px-4 py-3 t-caption text-ink-2">
          آپلود ناتمام: {data.resumableUpload.filename} (
          {percent(
            Math.round(
              (data.resumableUpload.receivedBytes / data.resumableUpload.totalBytes) * 100,
            ),
          )}{' '}
          دریافت شده)
        </div>
      )}

      <Field label="عنوان فصل">
        <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
      </Field>
      <Button
        size="S"
        variant="secondary"
        loading={saveMeta.isPending}
        onClick={() => saveMeta.mutate()}
      >
        ذخیرهٔ عنوان
      </Button>

      <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
        <span className="t-h4 text-ink">فایل صوتی</span>
        <input
          ref={fileRef}
          type="file"
          accept={req.formats.map((x) => `.${x}`).join(',')}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void uploadFile(f);
          }}
        />
        {phase === 'uploading' ? (
          <div className="flex flex-col gap-2">
            <span className="flex items-center gap-2 t-body text-ink-2">
              <Loader2 size={18} className="animate-spin" />
              در حال آپلود… {percent(Math.round(progress * 100))}
            </span>
            <Progress value={progress} />
          </div>
        ) : phase === 'processing' ? (
          <span className="flex items-center gap-2 t-body text-ink-2">
            <Loader2 size={18} className="animate-spin" />
            پردازش فایل در سرور…
          </span>
        ) : (
          <Button icon={Upload} onClick={() => fileRef.current?.click()} disabled={busy}>
            {data.resumableUpload ? 'ادامه یا جایگزینی فایل' : 'انتخاب فایل'}
          </Button>
        )}
        {ep.status === EpisodeStatus.PROCESSING && (
          <EmptyState
            icon={Loader2}
            title="در حال پردازش"
            text="پس از اتمام پردازش می‌توانید برای بازبینی ارسال کنید."
          />
        )}
      </div>

      {canSubmit && (
        <Button loading={submitReview.isPending} onClick={() => submitReview.mutate()}>
          ارسال برای بازبینی کیفی
        </Button>
      )}

      {data.otherEpisodes.length > 0 && (
        <section className="flex flex-col gap-2 border-t border-line pt-6">
          <span className="t-h4 text-ink">فصل‌های دیگر این نسخه</span>
          {data.otherEpisodes.map((o) => (
            <Link
              key={o.id}
              href={`/studio/episodes/${o.id}/upload`}
              className="t-caption text-accent"
            >
              فصل {num(o.number)} — {o.title}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
