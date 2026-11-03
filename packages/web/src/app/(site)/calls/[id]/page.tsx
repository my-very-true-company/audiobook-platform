'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import {
  Award,
  Bell,
  BellOff,
  ChevronLeft,
  Clock,
  GitCompare,
  Headphones,
  Info,
  MicVocal,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { NarratorCallStatus } from '@nava/domain';
import { del, errorMessage, get, post } from '@/lib/api';
import type { Application, CallView, SelectionResult } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useSupportApplication } from '@/hooks/useActions';
import { Cover } from '@/components/ui/Cover';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, RightsBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip, Field, TextArea, TextInput } from '@/components/ui/Controls';
import { AudioUploadField } from '@/components/ui/AudioUpload';
import { Sample } from '@/components/ui/Sample';
import { Lifecycle } from '@/components/ui/Progress';
import { AuditionCard, Seats } from '@/components/cards/Cards';
import { Tag } from '@/components/cards/EditionRow';
import { EmptyState, ErrorBanner, ListSkeleton, Skeleton } from '@/components/states/States';
import { cn, dec, jDate, num } from '@/utils/format';

type AppSort = 'top' | 'new';

export default function CallPageView() {
  const { id } = useParams<{ id: string }>();
  const {
    data: call,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['call', id],
    queryFn: () => get<CallView>(`/calls/${id}`),
  });

  const showResultQuery = !!call && call.status !== NarratorCallStatus.OPEN;
  const { data: result, isLoading: loadingResult } = useQuery({
    queryKey: ['call-result', id],
    queryFn: async () => {
      try {
        return await get<SelectionResult>(`/calls/${id}/result`);
      } catch (e) {
        if (axios.isAxiosError(e) && e.response?.status === 404) return null;
        throw e;
      }
    },
    enabled: showResultQuery,
    retry: false,
  });

  if (isLoading) return <CallSkeleton />;
  if (error || !call)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="این فراخوان پیدا نشد"
          text={error ? errorMessage(error) : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );

  if (showResultQuery && loadingResult) return <CallSkeleton />;
  if (result && call.status !== NarratorCallStatus.OPEN)
    return <ResultView call={call} result={result} />;

  return <OpenCallView call={call} />;
}

function ResultView({ call, result }: { call: CallView; result: SelectionResult }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin } = useAuth();
  const e = result.edition;
  const following = call.edition.viewer?.following ?? false;

  const follow = useMutation({
    mutationFn: () =>
      following
        ? del(`/follows?targetType=edition&targetId=${e.id}`)
        : post('/follows', { targetType: 'edition', targetId: e.id }),
    onSuccess: () => {
      toast.success(
        following ? 'دیگر اعلان فصل‌های تازه را نمی‌گیرید' : 'از انتشار فصل‌های تازه باخبر می‌شوید',
      );
      void qc.invalidateQueries({ queryKey: ['call', call.id] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <div className="flex flex-col pb-20">
      <section className="bg-night text-night-text">
        <div className="page flex flex-col gap-8 py-10">
          <div className="flex items-center gap-2 t-caption text-night-muted">
            <Link href="/search?tab=projects">پروژه‌ها</Link>
            <ChevronLeft size={14} />
            <Link href={`/books/${e.bookId}`}>{e.book.title}</Link>
            <ChevronLeft size={14} />
            <span className="text-night-text">نتیجهٔ انتخاب</span>
          </div>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <Cover title={e.book.title} author={e.book.author} tone={e.book.coverTone} size="L" />
            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <Badge status="selected" className="self-start" />
              <h1 className="text-[36px] leading-[1.35] font-extrabold">
                گویندگان «{e.title}» انتخاب شدند
              </h1>
              <p className="t-body-l text-night-muted">
                {result.publicSummary ??
                  'تیم نوا پس از بازبینی فنی و کیفی و با در نظر گرفتن حمایت جامعه، گویندگان این نسخه را انتخاب کرد.'}
              </p>
              <div className="flex flex-wrap gap-4 t-caption text-night-muted">
                <span>{jDate(result.finalizedAt, true)}</span>
                <span>{num(result.counts.auditions)} آزمون</span>
                <span>{num(result.counts.supporters)} حامی در جامعه</span>
              </div>
              {result.publicNote && <p className="t-body text-night-muted">{result.publicNote}</p>}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {result.picks.map((pick) => (
              <div
                key={pick.applicationId}
                className="flex flex-col gap-3 rounded-[14px] bg-night-surface p-5"
              >
                <div className="flex items-start gap-3">
                  {pick.narrator && (
                    <Avatar initials={pick.narrator.initials} seed={pick.narrator.id} size={48} />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="t-h4">{pick.narrator?.displayName ?? 'گوینده'}</span>
                    <span className="t-caption text-night-muted">{pick.role}</span>
                    <span className="flex flex-wrap gap-2 t-caption text-night-muted">
                      {pick.supportRank > 0 && <span>رتبهٔ حمایت: {num(pick.supportRank)}</span>}
                      {pick.communitySupport > 0 && <span>{num(pick.communitySupport)} حمایت</span>}
                      {pick.editorialScore != null && (
                        <span>امتیاز بازبینی: {dec(pick.editorialScore)}</span>
                      )}
                    </span>
                  </div>
                  <Award size={20} className="shrink-0 text-night-accent" />
                </div>
                <p className="t-body text-night-text">{pick.rationale}</p>
                <Button
                  variant="ghost"
                  size="S"
                  href={`/applications/${pick.applicationId}`}
                  className="self-start text-night-text"
                >
                  مشاهدهٔ پیشنهاد
                </Button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button icon={Headphones} href={`/editions/${e.id}`}>
              صفحهٔ نسخه
            </Button>
            <Button
              variant="secondary"
              icon={following ? BellOff : Bell}
              loading={follow.isPending}
              onClick={() => requireLogin() && follow.mutate()}
            >
              {following ? 'لغو دنبال‌کردن' : 'دنبال‌کردن انتشار'}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function OpenCallView({ call }: { call: CallView }) {
  const [sort, setSort] = useState<AppSort>('top');
  const [compare, setCompare] = useState<string[]>([]);
  const supportApp = useSupportApplication();

  const { data: applications, isLoading } = useQuery({
    queryKey: ['call-apps', call.id, sort],
    queryFn: () => get<Application[]>(`/calls/${call.id}/applications`, { sort }),
  });

  const compareApps = useMemo(
    () => (applications ?? []).filter((a) => compare.includes(a.id)),
    [applications, compare],
  );

  const toggleCompare = (appId: string) => {
    setCompare((prev) => {
      if (prev.includes(appId)) return prev.filter((x) => x !== appId);
      if (prev.length >= 2) return [prev[1], appId];
      return [...prev, appId];
    });
  };

  const e = call.edition;
  const brief = e.creativeBrief;

  return (
    <div className="flex flex-col pb-20">
      <div className="page flex items-center gap-2 pt-6 t-caption text-ink-3">
        <Link href="/search?tab=projects">پروژه‌ها</Link>
        <ChevronLeft size={14} />
        <Link href={`/books/${e.bookId}`}>{e.book.title}</Link>
        <ChevronLeft size={14} />
        <span className="text-ink">فراخوان گوینده</span>
      </div>

      <section className="page flex flex-col gap-8 pt-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
          <Cover title={e.book.title} author={e.book.author} tone={e.book.coverTone} size="L" />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge status="applications" />
              <RightsBadge status={e.book.rightsStatus} />
            </div>
            <h1 className="text-[36px] leading-[1.35] font-extrabold text-ink">{e.title}</h1>
            <p className="t-body text-ink-2">
              {e.book.author}
              {e.book.translator && ` · ترجمهٔ ${e.book.translator}`}
            </p>
            {brief && (
              <div className="flex flex-wrap gap-1.5">
                {brief.items.map((it) => (
                  <Tag key={it.dimensionKey}>
                    {it.label}: {it.value}
                  </Tag>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-x-6 gap-y-2 t-body text-ink-2">
              <span className="flex items-center gap-1.5">
                <Users size={16} />
                {num(call.stats.waitingListeners)} شنونده منتظر
              </span>
              <span>{num(call.stats.applicants)} متقاضی</span>
              <span>{num(call.stats.competingAuditions)} آزمون در رقابت</span>
              <span className="flex items-center gap-1.5">
                <Clock size={16} />
                {num(call.daysLeft)} روز تا پایان فراخوان
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 rounded-[14px] border border-line bg-surface px-5 py-4">
              <Seats slots={call.slots} filled={call.slotsFilled} />
              <span className="t-body-strong text-ink">
                {num(call.slots)} جایگاه گوینده · پایان: {jDate(call.closesAt)}
              </span>
            </div>
            {call.auditionText && (
              <div className="rounded-[10px] bg-paper p-4">
                <span className="t-caption-strong text-ink">متن آزمون</span>
                <p className="mt-2 t-body whitespace-pre-line text-ink-2">{call.auditionText}</p>
              </div>
            )}
          </div>
        </div>
        <Lifecycle step={3} />
      </section>

      <div className="page flex flex-col-reverse gap-8 pt-10 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-8">
          <section className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="t-h2 text-ink">آزمون‌های صدا</h2>
                <p className="t-body text-ink-3">
                  تا {num(call.maxSupportsPerUser)} آزمون را می‌توانید حمایت کنید
                  {call.viewer != null && ` (${num(call.viewer.supportsUsed)} استفاده‌شده)`}.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Chip
                  label="بیشترین حمایت"
                  active={sort === 'top'}
                  onClick={() => setSort('top')}
                />
                <Chip label="تازه‌ترین" active={sort === 'new'} onClick={() => setSort('new')} />
                {compare.length > 0 && (
                  <Chip
                    label="پاک کردن مقایسه"
                    active
                    icon={GitCompare}
                    onClick={() => setCompare([])}
                  />
                )}
              </div>
            </div>

            {compareApps.length === 2 && (
              <div className="grid gap-4 border border-accent bg-accent-tint/30 p-4 md:grid-cols-2 rounded-[14px]">
                <span className="col-span-full t-caption-strong text-ink">مقایسهٔ دو آزمون</span>
                {compareApps.map((a) => (
                  <AuditionCard
                    key={a.id}
                    application={a}
                    bookTitle={e.book.title}
                    onSupport={() =>
                      supportApp.toggle(a.id, a.viewerSupported, a.narrator?.displayName)
                    }
                    busy={supportApp.isPending}
                  />
                ))}
              </div>
            )}

            {isLoading ? (
              <ListSkeleton rows={3} />
            ) : applications?.length ? (
              <div className="grid gap-6 md:grid-cols-2">
                {applications.map((a) => (
                  <div key={a.id} className="relative flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => toggleCompare(a.id)}
                      className={cn(
                        'absolute start-3 top-3 z-10 rounded-full px-2 py-1 t-overline',
                        compare.includes(a.id)
                          ? 'bg-accent text-inverse'
                          : 'bg-surface/90 text-ink-3 shadow-sm',
                      )}
                    >
                      {compare.includes(a.id) ? 'در مقایسه' : 'مقایسه'}
                    </button>
                    <AuditionCard
                      application={a}
                      bookTitle={e.book.title}
                      onSupport={() =>
                        supportApp.toggle(a.id, a.viewerSupported, a.narrator?.displayName)
                      }
                      busy={supportApp.isPending}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Headphones}
                title="هنوز آزمونی ثبت نشده"
                text="به محض بارگذاری اولین آزمون‌ها، اینجا نمایش داده می‌شوند."
              />
            )}
          </section>
        </div>

        <aside className="flex w-full shrink-0 flex-col gap-5 lg:sticky lg:top-24 lg:w-[380px] lg:self-start">
          <ApplyAuditionPanel call={call} />
          <SelectionHow call={call} />
        </aside>
      </div>
    </div>
  );
}

function ApplyAuditionPanel({ call }: { call: CallView }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin, isNarrator, user } = useAuth();
  const [pitch, setPitch] = useState('');
  const [proposal, setProposal] = useState('');
  const [availability, setAvailability] = useState('');
  const [assetId, setAssetId] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);

  const mine = call.viewer?.applicationId;

  const apply = useMutation({
    mutationFn: () =>
      post(`/calls/${call.id}/applications`, {
        pitch: pitch.trim(),
        availabilityNote: availability.trim() || undefined,
        auditionAssetId: assetId,
        proposal: { description: proposal.trim() },
      }),
    onSuccess: () => {
      toast.success('آزمون شما ثبت شد');
      void qc.invalidateQueries({ queryKey: ['call', call.id] });
      void qc.invalidateQueries({ queryKey: ['call-apps', call.id] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (mine) {
    return (
      <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-6">
        <span className="t-h4 text-ink">آزمون شما</span>
        <p className="t-caption text-ink-3">برای این فراخوان قبلاً درخواست ثبت کرده‌اید.</p>
        <Button size="S" href={`/applications/${mine}`}>
          مشاهدهٔ درخواست
        </Button>
      </div>
    );
  }

  if (call.status !== NarratorCallStatus.OPEN) return null;

  if (!user) {
    return (
      <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-6">
        <span className="t-h4 text-ink">ارسال آزمون</span>
        <p className="t-caption text-ink-3">برای شرکت در فراخوان وارد شوید.</p>
        <Button size="S" onClick={() => requireLogin()}>
          ورود
        </Button>
      </div>
    );
  }

  if (!isNarrator) {
    return (
      <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-6">
        <span className="t-h4 text-ink">ارسال آزمون</span>
        <p className="t-caption text-ink-3">
          فقط گویندگان فعال می‌توانند آزمون بفرستند. ابتدا پروفایل گوینده را تکمیل و فعال کنید.
        </p>
        <Button size="S" icon={MicVocal} href="/account#narrator">
          فعال‌سازی گوینده
        </Button>
      </div>
    );
  }

  const pitchOk = pitch.trim().length >= 10;
  const proposalOk = proposal.trim().length >= 20;
  const durationOk =
    !assetId || (durationSec >= call.auditionMinSec && durationSec <= call.auditionMaxSec);
  const canSubmit = !!assetId && pitchOk && proposalOk && durationOk && !apply.isPending;

  return (
    <div className="flex flex-col gap-4 rounded-[14px] border border-accent/40 bg-surface p-6">
      <div className="flex flex-col gap-1">
        <span className="t-h4 text-ink">ارسال آزمون</span>
        <span className="t-caption text-ink-3">
          مدت مجاز: {num(call.auditionMinSec)} تا {num(call.auditionMaxSec)} ثانیه
        </span>
      </div>

      <AudioUploadField
        purpose="audition"
        contextId={call.id}
        label="آپلود فایل آزمون"
        onReady={(r) => {
          setAssetId(r.assetId);
          setDurationSec(r.durationSec);
          if (r.durationSec < call.auditionMinSec || r.durationSec > call.auditionMaxSec) {
            toast.error(
              `مدت فایل باید بین ${num(call.auditionMinSec)} و ${num(call.auditionMaxSec)} ثانیه باشد`,
            );
          } else {
            toast.success('فایل آزمون آماده است');
          }
        }}
      />

      {assetId && (
        <Sample
          sampleKey={assetId}
          grantPath={`/playback/assets/${assetId}`}
          durationSec={durationSec}
          title="پیش‌شنوایی آزمون"
        />
      )}

      <Field label="پیام کوتاه (pitch)" help="دست‌کم ۱۰ نویسه">
        <TextInput
          value={pitch}
          onChange={(e) => setPitch(e.target.value)}
          maxLength={300}
          placeholder="چرا برای این نسخه مناسب هستید؟"
        />
      </Field>
      <Field label="پیشنهاد اجرایی" help="دست‌کم ۲۰ نویسه">
        <TextArea
          value={proposal}
          onChange={(e) => setProposal(e.target.value)}
          rows={4}
          maxLength={2000}
          placeholder="رویکرد اجرایی، لحن، و نکات خلاقانه…"
        />
      </Field>
      <Field label="دسترسی زمانی (اختیاری)">
        <TextInput
          value={availability}
          onChange={(e) => setAvailability(e.target.value)}
          maxLength={200}
          placeholder="مثلاً: هفته‌ای ۱۰ ساعت"
        />
      </Field>

      <Button loading={apply.isPending} disabled={!canSubmit} onClick={() => apply.mutate()}>
        ثبت درخواست
      </Button>
      {assetId && !durationOk && (
        <p className="t-caption text-unavailable">مدت فایل خارج از بازهٔ مجاز فراخوان است.</p>
      )}
    </div>
  );
}

function SelectionHow({ call }: { call: CallView }) {
  const weights = call.scoringWeights;
  return (
    <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
      <span className="t-h4 text-ink">انتخاب چگونه انجام می‌شود؟</span>
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2">
          <Users size={16} />
        </span>
        <span className="flex flex-col gap-1">
          <span className="t-body-strong text-ink">حمایت جامعه</span>
          <span className="t-caption text-ink-3">
            شنوندگان می‌توانند از چند آزمون حمایت کنند. حمایت‌ها یکی از سیگنال‌های مهم هستند، اما
            تنها معیار نیستند.
          </span>
        </span>
      </div>
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2">
          <ShieldCheck size={16} />
        </span>
        <span className="flex flex-col gap-1">
          <span className="t-body-strong text-ink">بازبینی فنی و کیفی</span>
          <span className="t-caption text-ink-3">
            تیم نوا کیفیت صدا، انطباق با شرح خلاقانه و قابلیت اجرا را ارزیابی می‌کند.
          </span>
        </span>
      </div>
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2">
          <Scale size={16} />
        </span>
        <span className="flex flex-col gap-1">
          <span className="t-body-strong text-ink">ترکیب نهایی</span>
          <span className="t-caption text-ink-3">
            {weights
              ? `وزن‌دهی: ${Object.entries(weights)
                  .map(([k, v]) => `${k} ${percentWeight(v)}`)
                  .join(' · ')}`
              : 'نتیجه از ترکیب حمایت شنوندگان و نظر تیم تولید به‌دست می‌آید.'}
          </span>
        </span>
      </div>
      {call.resultsExpectedAt && (
        <div className="flex items-start gap-2 rounded-[10px] bg-paper p-3">
          <Info size={16} className="mt-0.5 shrink-0 text-ink-3" />
          <p className="t-caption text-ink-3">
            اعلام نتیجهٔ تقریبی: {jDate(call.resultsExpectedAt)}
          </p>
        </div>
      )}
    </div>
  );
}

function percentWeight(w: number) {
  return `${num(Math.round(w * 100))}٪`;
}

function CallSkeleton() {
  return (
    <div className="page flex flex-col gap-8 py-8">
      <Skeleton className="h-4 w-64" />
      <div className="flex gap-8">
        <Skeleton className="h-[264px] w-[176px]" />
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      </div>
      <ListSkeleton rows={3} />
    </div>
  );
}
