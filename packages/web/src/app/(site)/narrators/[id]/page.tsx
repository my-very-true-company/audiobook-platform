'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, ChevronLeft, CircleCheck, MapPin, MicVocal, Star } from 'lucide-react';
import { errorMessage, get, post, del } from '@/lib/api';
import type { NarratorProfile } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Cover } from '@/components/ui/Cover';
import { Button } from '@/components/ui/Button';
import { Rating, Tabs } from '@/components/ui/Controls';
import { Sample } from '@/components/ui/Sample';
import { EditionRow, ReviewRow } from '@/components/cards/EditionRow';
import { EmptyState, ErrorBanner, ListSkeleton, Skeleton } from '@/components/states/States';
import { compact, num } from '@/utils/format';

type TabKey = 'works' | 'reviews' | 'active';

export default function NarratorProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['narrator', id],
    queryFn: () => get<NarratorProfile>(`/narrators/${id}`),
  });
  const [tab, setTab] = useState<TabKey>('works');

  if (isLoading) return <NarratorSkeleton />;
  if (error || !data)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="این گوینده پیدا نشد"
          text={error ? errorMessage(error) : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );

  const go = (k: TabKey) => {
    setTab(k);
    document.getElementById(`sec-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex flex-col pb-20">
      <Hero data={data} />
      <div className="page pt-8">
        <Tabs
          value={tab}
          onChange={go}
          tabs={[
            { key: 'works', label: `آثار (${num(data.works.length)})` },
            { key: 'reviews', label: `نظرها (${num(data.reviews.length)})` },
            { key: 'active', label: `فعال (${num(data.activeProjects.length)})` },
          ]}
        />
      </div>
      <div className="page flex flex-col gap-12 pt-8">
        <Works data={data} />
        <Reviews data={data} />
        <Active data={data} />
      </div>
    </div>
  );
}

function Hero({ data }: { data: NarratorProfile }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { requireLogin } = useAuth();
  const following = data.viewer?.following ?? false;

  const follow = useMutation({
    mutationFn: () =>
      following
        ? del(`/follows?targetType=narrator&targetId=${data.id}`)
        : post('/follows', { targetType: 'narrator', targetId: data.id }),
    onSuccess: () => {
      toast.success(
        following
          ? 'دیگر از فعالیت این گوینده باخبر نمی‌شوید'
          : 'از انتشار آثار تازهٔ این گوینده باخبر می‌شوید',
      );
      void qc.invalidateQueries({ queryKey: ['narrator', data.id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const s = data.stats;
  const voiceSample = data.voiceSampleAssetId
    ? {
        key: 'voice',
        grantPath: `/playback/assets/${data.voiceSampleAssetId}`,
        title: 'نمونهٔ صدا',
        durationSec: 0,
      }
    : null;

  return (
    <section className="bg-night text-night-text">
      <div className="page flex flex-col gap-8 pt-6 pb-10">
        <div className="flex items-center gap-2 t-caption text-night-muted">
          <Link href="/search?tab=narrators">گویندگان</Link>
          <ChevronLeft size={14} />
          <span className="text-night-text">{data.displayName}</span>
        </div>
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
          <Avatar initials={data.initials} seed={data.id} size={96} />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[36px] leading-[1.4] font-extrabold">{data.displayName}</h1>
              {data.platformVerified && (
                <span className="inline-flex items-center gap-1 rounded-full border border-night-muted px-2.5 py-1 t-caption-strong">
                  <CircleCheck size={14} className="text-direction" />
                  تأییدشده
                </span>
              )}
              {data.isNew && (
                <span className="rounded-full bg-night-raised px-2.5 py-1 t-caption-strong">
                  تازه‌کار در نوا
                </span>
              )}
            </div>
            {data.headline && <p className="t-body-l text-night-muted">{data.headline}</p>}
            <div className="flex flex-wrap items-center gap-6">
              <Rating
                value={s.ratingAverage}
                count={s.ratingCount}
                className="[&_*]:!text-night-text"
              />
              <span className="t-caption text-night-muted">
                {num(s.completedEditions)} نسخهٔ تکمیل‌شده
              </span>
              <span className="t-caption text-night-muted">{compact(s.totalListeners)} شنونده</span>
              <span className="t-caption text-night-muted">
                {compact(data.followers)} دنبال‌کننده
              </span>
            </div>
            {data.bio && <p className="max-w-[640px] t-body text-night-muted">{data.bio}</p>}
            {data.city && (
              <span className="flex items-center gap-1.5 t-caption text-night-muted">
                <MapPin size={14} />
                {data.city}
              </span>
            )}
            {data.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {data.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-night-raised px-3 py-1 t-caption text-night-text"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
            {voiceSample && (
              <Sample
                sampleKey={voiceSample.key}
                grantPath={voiceSample.grantPath}
                durationSec={voiceSample.durationSec}
                title={voiceSample.title}
                subtitle={data.displayName}
                className="max-w-md border-night-muted bg-night-surface [&_.bg-line-strong]:bg-night-muted [&_.bg-accent]:bg-night-accent [&_.text-ink-3]:text-night-muted"
              />
            )}
            {data.samples.length > 0 && (
              <div className="flex max-w-md flex-col gap-2">
                {data.samples.map((sample) => (
                  <Sample
                    key={sample.assetId}
                    sampleKey={sample.assetId}
                    grantPath={`/playback/assets/${sample.assetId}`}
                    durationSec={sample.durationSec}
                    title={sample.title}
                    subtitle={data.displayName}
                    className="border-night-muted bg-night-surface [&_.bg-line-strong]:bg-night-muted [&_.bg-accent]:bg-night-accent [&_.text-ink-3]:text-night-muted"
                  />
                ))}
              </div>
            )}
            {!data.viewer?.isSelf && (
              <div className="pt-2">
                <Button
                  variant="secondary"
                  icon={following ? BellOff : Bell}
                  loading={follow.isPending}
                  onClick={() => requireLogin() && follow.mutate()}
                >
                  {following ? 'لغو دنبال‌کردن' : 'دنبال کردن'}
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Works({ data }: { data: NarratorProfile }) {
  return (
    <section id="sec-works" className="flex scroll-mt-24 flex-col gap-4">
      <h2 className="t-h2 text-ink">آثار</h2>
      {data.works.length ? (
        <div className="flex flex-col gap-4">
          {data.works.map((e) => (
            <EditionRow key={e.id} edition={e} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={MicVocal}
          title="هنوز اثری منتشر نشده"
          text="پس از انتشار نخستین نسخه، اینجا نمایش داده می‌شود."
        />
      )}
    </section>
  );
}

function Reviews({ data }: { data: NarratorProfile }) {
  return (
    <section id="sec-reviews" className="flex scroll-mt-24 flex-col gap-3">
      <h2 className="t-h2 text-ink">نظر شنوندگان</h2>
      {data.reviews.length ? (
        <div className="rounded-[14px] border border-line bg-surface px-5">
          {data.reviews.map((r) => (
            <ReviewRow
              key={r.id}
              review={{
                ...r,
                criteria: {},
                edition: r.edition ? { id: r.edition.id, title: r.edition.title } : null,
              }}
            />
          ))}
        </div>
      ) : (
        <EmptyState icon={Star} title="هنوز نظری ثبت نشده" />
      )}
    </section>
  );
}

function Active({ data }: { data: NarratorProfile }) {
  return (
    <section id="sec-active" className="flex scroll-mt-24 flex-col gap-4">
      <h2 className="t-h2 text-ink">پروژه‌های فعال</h2>
      {data.activeProjects.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {data.activeProjects.map((p) =>
            p.kind === 'producing' && p.edition ? (
              <Link
                key={p.edition.id}
                href={`/editions/${p.edition.id}`}
                className="flex gap-3 rounded-[14px] border border-line bg-surface p-4 hover:border-line-strong"
              >
                <Cover title={p.edition.book.title} tone={p.edition.book.coverTone} size="XS" />
                <span className="flex flex-col">
                  <span className="t-overline text-ink-3">در حال تولید</span>
                  <span className="t-body-strong text-ink">{p.edition.book.title}</span>
                  <span className="t-caption text-ink-3">{p.edition.title}</span>
                </span>
              </Link>
            ) : p.kind === 'competing' ? (
              <Link
                key={p.applicationId}
                href={`/applications/${p.applicationId}`}
                className="flex gap-3 rounded-[14px] border border-line bg-surface p-4 hover:border-line-strong"
              >
                {p.edition && (
                  <Cover title={p.edition.book.title} tone={p.edition.book.coverTone} size="XS" />
                )}
                <span className="flex flex-col">
                  <span className="t-overline text-accent">در رقابت فراخوان</span>
                  <span className="t-body-strong text-ink">
                    {p.edition?.book.title ?? 'پروژهٔ در حال شکل‌گیری'}
                  </span>
                  <span className="t-caption text-ink-3">{num(p.supportCount)} حمایت جامعه</span>
                </span>
              </Link>
            ) : null,
          )}
        </div>
      ) : (
        <EmptyState
          icon={MicVocal}
          title="پروژهٔ فعالی نیست"
          text="فراخوان‌ها و تولیدهای جاری اینجا دیده می‌شوند."
        />
      )}
    </section>
  );
}

function NarratorSkeleton() {
  return (
    <div className="bg-night py-10">
      <div className="page flex gap-8">
        <Skeleton className="size-28 rounded-full opacity-20" />
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-10 w-48 opacity-20" />
          <Skeleton className="h-16 w-full opacity-20" />
        </div>
      </div>
      <div className="page pt-8">
        <ListSkeleton rows={3} />
      </div>
    </div>
  );
}
