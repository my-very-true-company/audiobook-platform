'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  ArrowUpLeft,
  AudioLines,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Disc3,
  MicVocal,
  ShoppingBag,
  Sparkles,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { errorMessage, get } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { faDate } from '@/components/admin/ui';
import {
  ChartCard,
  DonutChart,
  HBarChart,
  SparkBars,
  chartColor,
} from '@/components/admin/charts';
import { EDITION_STATUS_LABEL, REQUEST_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { cn, num, toman } from '@/utils/format';

interface AdminDashboard {
  stats: { activeListeners?: number; projectsInProduction?: number; publishedEditions?: number };
  revenue: {
    gross?: number;
    platform?: number;
    narrators?: number;
    rightsHolder?: number;
    fees?: number;
    refunds?: number;
  };
  counts: { users: number; books: number; editions: number };
  queues: {
    requestsAtTarget: number;
    pendingTechnicalChecks: number;
    episodesToReview: number;
    approvedNotPublished: number;
    failedProcessing: number;
    narratorsToVerify: number;
    openReports: number;
  };
  recentEvents: { id: string; type: string; occurredAt: string; actorId: string | null }[];
  charts?: {
    editionsByStatus: { status: string; count: number }[];
    requestsByStatus: { status: string; count: number }[];
    revenueShares: { key: string; label: string; amount: number }[];
    queues: { key: string; count: number }[];
    eventsByDay: { day: string; count: number }[];
  };
}

const QUEUE_LABEL: Record<string, string> = {
  requestsAtTarget: 'درخواست در هدف',
  pendingTechnicalChecks: 'تست صوت',
  episodesToReview: 'بازبینی فصل',
  approvedNotPublished: 'آمادهٔ انتشار',
  failedProcessing: 'پردازش ناموفق',
  narratorsToVerify: 'تأیید گوینده',
  openReports: 'گزارش محتوا',
};

function shortDay(isoDay: string) {
  return new Date(`${isoDay}T12:00:00`).toLocaleDateString('fa-IR', {
    month: 'numeric',
    day: 'numeric',
  });
}

const QUEUES: { key: keyof AdminDashboard['queues']; label: string; href: string; perm?: string }[] = [
  { key: 'requestsAtTarget', label: 'درخواست‌های رسیده به هدف', href: '/admin/requests', perm: 'request.manage' },
  { key: 'pendingTechnicalChecks', label: 'تست صوت در انتظار بررسی فنی', href: '/admin/calls', perm: 'casting.evaluate' },
  { key: 'episodesToReview', label: 'فصل آمادهٔ بازبینی', href: '/admin/review', perm: 'episode.review' },
  { key: 'approvedNotPublished', label: 'فصل تأییدشدهٔ منتشرنشده', href: '/admin/review', perm: 'episode.publish' },
  { key: 'failedProcessing', label: 'پردازش صوتی ناموفق', href: '/admin/media?status=failed', perm: 'episode.review' },
  {
    key: 'narratorsToVerify',
    label: 'گوینده در انتظار تأیید',
    href: '/admin/users?narratorStatus=pending_verification',
    perm: 'narrator.verify',
  },
  { key: 'openReports', label: 'گزارش محتوای باز', href: '/admin/moderation', perm: 'moderation.act' },
];

const SHORTCUTS: { href: string; label: string; icon: LucideIcon; perm?: string; hint: string }[] = [
  { href: '/admin/users', label: 'کاربران', icon: Users, perm: 'user.manage', hint: 'نقش‌ها و تأیید گویندگی' },
  { href: '/admin/books', label: 'کتاب‌ها', icon: BookOpen, perm: 'book.manage', hint: 'کاتالوگ و حقوق' },
  { href: '/admin/requests', label: 'درخواست‌ها', icon: ClipboardList, perm: 'request.manage', hint: 'تقاضای تولید' },
  { href: '/admin/editions', label: 'نسخه‌ها', icon: Disc3, perm: 'edition.manage', hint: 'تولید و انتشار' },
  { href: '/admin/calls', label: 'کستینگ', icon: MicVocal, perm: 'casting.evaluate', hint: 'فراخوان و انتخاب' },
  { href: '/admin/review', label: 'بازبینی', icon: Wrench, perm: 'episode.review', hint: 'کیفیت فصل‌ها' },
  { href: '/admin/commerce', label: 'خریدها', icon: ShoppingBag, perm: 'finance.read', hint: 'پرداخت و دسترسی' },
  { href: '/admin/finance', label: 'مالی', icon: Wallet, perm: 'finance.read', hint: 'درآمد و تسویه' },
  { href: '/admin/media', label: 'رسانه', icon: AudioLines, perm: 'episode.review', hint: 'پردازش صوت' },
];

export default function AdminDashboardPage() {
  const { can, user } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => get<AdminDashboard>('/admin/dashboard'),
  });

  if (isLoading) return <ListSkeleton rows={6} />;
  if (error) {
    return (
      <ErrorBanner title="داشبورد در دسترس نیست" text={errorMessage(error)} onRetry={() => void refetch()} />
    );
  }
  if (!data) return null;

  const visibleQueues = QUEUES.filter((q) => !q.perm || can(q.perm));
  const attention = visibleQueues.reduce((sum, q) => sum + data.queues[q.key], 0);
  const shortcuts = SHORTCUTS.filter((s) => !s.perm || can(s.perm));

  const metrics: {
    label: string;
    value: string;
    href?: string;
    icon: LucideIcon;
    tone: string;
  }[] = [
    {
      label: 'کاربران',
      value: num(data.counts.users),
      href: can('user.manage') ? '/admin/users' : undefined,
      icon: Users,
      tone: 'bg-direction-soft text-direction',
    },
    {
      label: 'کتاب‌ها',
      value: num(data.counts.books),
      href: can('book.manage') ? '/admin/books' : undefined,
      icon: BookOpen,
      tone: 'bg-selection-soft text-selection',
    },
    {
      label: 'نسخه‌ها',
      value: num(data.counts.editions),
      href: can('edition.manage') ? '/admin/editions' : undefined,
      icon: Disc3,
      tone: 'bg-production-soft text-production',
    },
    {
      label: 'شنوندگان فعال',
      value: num(data.stats.activeListeners ?? 0),
      icon: Sparkles,
      tone: 'bg-published-soft text-published',
    },
    {
      label: 'در تولید',
      value: num(data.stats.projectsInProduction ?? 0),
      icon: Wrench,
      tone: 'bg-accent-soft text-accent',
    },
    {
      label: 'منتشرشده',
      value: num(data.stats.publishedEditions ?? 0),
      icon: CheckCircle2,
      tone: 'bg-selected-soft text-selected',
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <section className="relative overflow-hidden rounded-[28px] border border-line bg-night px-6 py-7 text-night-text sm:px-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -start-16 top-0 size-56 rounded-full bg-night-accent/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -end-10 bottom-0 size-48 rounded-full bg-direction/30 blur-3xl"
        />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="t-overline text-night-muted">پنل مدیریت نوا</p>
            <h1 className="mt-2 t-h1 text-night-text">
              {user?.displayName ? `${user.displayName}، خوش آمدید` : 'داشبورد'}
            </h1>
            <p className="mt-2 t-body text-night-muted">
              خلاصهٔ وضعیت پلتفرم و صف‌هایی که امروز به توجه تیم نیاز دارند.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <HeroChip
              label="نیازمند اقدام"
              value={num(attention)}
              hot={attention > 0}
            />
            <HeroChip label="رویداد اخیر" value={num(data.recentEvents.length)} />
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((m) => (
          <MetricCard key={m.label} {...m} />
        ))}
      </div>

      {data.charts && (
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="t-h3 text-ink">نمودارها</h2>
            <p className="mt-0.5 t-caption text-ink-3">وضعیت کاتالوگ، صف‌ها، درآمد و فعالیت ۱۴ روز اخیر</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="وضعیت نسخه‌ها" description="توزیع نسخه‌ها بر اساس مرحلهٔ تولید">
              <HBarChart
                items={[...data.charts.editionsByStatus]
                  .sort((a, b) => b.count - a.count)
                  .map((r, i) => ({
                    key: r.status,
                    label: labelOf(EDITION_STATUS_LABEL, r.status),
                    value: r.count,
                    color: chartColor(i),
                  }))}
              />
            </ChartCard>

            <ChartCard title="وضعیت درخواست‌ها" description="تقاضای تولید در هر وضعیت">
              <HBarChart
                items={[...data.charts.requestsByStatus]
                  .sort((a, b) => b.count - a.count)
                  .map((r, i) => ({
                    key: r.status,
                    label: labelOf(REQUEST_STATUS_LABEL, r.status),
                    value: r.count,
                    color: chartColor(i + 2),
                  }))}
              />
            </ChartCard>

            <ChartCard title="بار صف‌های کاری" description="حجم موارد نیازمند اقدام">
              <HBarChart
                items={data.charts.queues
                  .filter((q) => {
                    const meta = QUEUES.find((x) => x.key === q.key);
                    return !meta?.perm || can(meta.perm);
                  })
                  .map((q, i) => ({
                    key: q.key,
                    label: QUEUE_LABEL[q.key] ?? q.key,
                    value: q.count,
                    color: q.count > 0 ? chartColor(0) : chartColor(i + 4),
                  }))}
              />
            </ChartCard>

            {can('finance.read') ? (
              <ChartCard title="سهم درآمد" description="تقسیم ناخالص بین ذی‌نفعان و کارمزد">
                <DonutChart
                  centerLabel="ناخالص"
                  centerValue={toman(data.revenue.gross ?? 0)}
                  items={data.charts.revenueShares
                    .filter((s) => s.amount > 0)
                    .map((s, i) => ({
                      key: s.key,
                      label: s.label,
                      value: s.amount,
                      color: chartColor(i),
                    }))}
                  emptyText="هنوز سهم درآمدی ثبت نشده"
                />
              </ChartCard>
            ) : (
              <ChartCard title="فهرست کاتالوگ" description="مقایسهٔ حجم موجودیت‌های اصلی">
                <HBarChart
                  items={[
                    { key: 'users', label: 'کاربران', value: data.counts.users, color: chartColor(0) },
                    { key: 'books', label: 'کتاب‌ها', value: data.counts.books, color: chartColor(1) },
                    { key: 'editions', label: 'نسخه‌ها', value: data.counts.editions, color: chartColor(2) },
                  ]}
                />
              </ChartCard>
            )}

            <ChartCard
              title="فعالیت سامانه"
              description="تعداد رویدادها در ۱۴ روز گذشته"
              className="lg:col-span-2"
            >
              <SparkBars
                items={data.charts.eventsByDay.map((d) => ({
                  key: d.day,
                  label: shortDay(d.day),
                  value: d.count,
                }))}
              />
            </ChartCard>
          </div>
        </section>
      )}

      {can('finance.read') && data.revenue && (
        <section className="overflow-hidden rounded-[24px] border border-line bg-surface">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-6 py-5">
            <div>
              <h2 className="t-h3 text-ink">درآمد</h2>
              <p className="mt-0.5 t-caption text-ink-3">تفکیک ناخالص، کارمزد و سهم‌ها</p>
            </div>
            <Link href="/admin/finance" className="inline-flex items-center gap-1 t-caption-strong text-accent hover:underline">
              جزئیات مالی
              <ArrowUpLeft size={14} />
            </Link>
          </div>
          <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">
            <RevenueCell label="ناخالص" value={toman(data.revenue.gross ?? 0)} emphasize />
            <RevenueCell label="کارمزد" value={toman(data.revenue.fees ?? 0)} />
            <RevenueCell label="استرداد" value={toman(data.revenue.refunds ?? 0)} />
            <RevenueCell label="پلتفرم" value={toman(data.revenue.platform ?? 0)} />
            <RevenueCell label="گویندگان" value={toman(data.revenue.narrators ?? 0)} />
            <RevenueCell label="حقوق‌دار" value={toman(data.revenue.rightsHolder ?? 0)} />
          </div>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="flex flex-col gap-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="t-h3 text-ink">صف‌های کاری</h2>
              <p className="mt-0.5 t-caption text-ink-3">مواردی که نیاز به اقدام تیم دارند</p>
            </div>
            {attention === 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-published-soft px-3 py-1 t-caption-strong text-published">
                <CheckCircle2 size={14} />
                صف خالی است
              </span>
            )}
          </div>
          <div className="grid gap-2.5">
            {visibleQueues.map((q) => {
              const n = data.queues[q.key];
              const hot = n > 0;
              return (
                <Link
                  key={q.key}
                  href={q.href}
                  className={cn(
                    'group flex items-center gap-4 rounded-2xl border px-4 py-3.5 transition-colors',
                    hot
                      ? 'border-accent/25 bg-accent-tint hover:border-accent/45'
                      : 'border-line bg-surface hover:border-line-strong hover:bg-paper',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-xl',
                      hot ? 'bg-accent text-inverse' : 'bg-sunken text-ink-3',
                    )}
                  >
                    {hot ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block t-body-strong text-ink">{q.label}</span>
                    <span className="t-caption text-ink-3">
                      {hot ? 'برای رسیدگی باز کنید' : 'موردی در صف نیست'}
                    </span>
                  </span>
                  <span className={cn('t-h3 tabular-nums', hot ? 'text-accent' : 'text-ink-3')}>
                    {num(n)}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="t-h3 text-ink">رویدادهای اخیر</h2>
              <p className="mt-0.5 t-caption text-ink-3">آخرین فعالیت‌های سامانه</p>
            </div>
            {can('audit.read') && (
              <Link href="/admin/events" className="t-caption-strong text-accent hover:underline">
                همه
              </Link>
            )}
          </div>
          <div className="flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-surface">
            {data.recentEvents.length === 0 ? (
              <p className="m-auto p-6 t-body text-ink-3">رویدادی ثبت نشده.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.recentEvents.slice(0, 10).map((e, i) => (
                  <li key={e.id} className="flex items-start gap-3 px-4 py-3.5">
                    <span
                      className={cn(
                        'mt-1.5 size-2 shrink-0 rounded-full',
                        i === 0 ? 'bg-accent' : 'bg-line-strong',
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate t-body-strong text-ink">{e.type}</span>
                      <span className="t-caption text-ink-3" dir="ltr">
                        {faDate(e.occurredAt)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="t-h3 text-ink">میانبرها</h2>
          <p className="mt-0.5 t-caption text-ink-3">دسترسی سریع به بخش‌های پرکاربرد</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {shortcuts.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="group flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 transition-all hover:-translate-y-0.5 hover:border-line-strong hover:bg-paper hover:shadow-[0_12px_28px_-18px_rgba(28,26,23,0.35)]"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-sunken text-ink-2 transition-colors group-hover:bg-ink group-hover:text-inverse">
                <s.icon size={18} />
              </span>
              <span>
                <span className="block t-label text-ink">{s.label}</span>
                <span className="t-caption text-ink-3">{s.hint}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function HeroChip({ label, value, hot }: { label: string; value: string; hot?: boolean }) {
  return (
    <div
      className={cn(
        'min-w-[140px] rounded-2xl border px-4 py-3',
        hot ? 'border-night-accent/40 bg-night-accent/15' : 'border-night-raised bg-night-surface',
      )}
    >
      <div className="t-caption text-night-muted">{label}</div>
      <div className={cn('mt-1 t-h2', hot ? 'text-night-accent' : 'text-night-text')}>{value}</div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  href,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  href?: string;
  icon: LucideIcon;
  tone: string;
}) {
  const body = (
    <div className="flex items-center gap-4 rounded-2xl bg-surface p-4 transition-colors shadow shadow-accent-soft">
      <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', tone)}>
        <Icon size={20} />
      </span>
      <div className="min-w-0">
        <div className="t-caption text-ink-3">{label}</div>
        <div className="t-h2 text-ink tabular-nums">{value}</div>
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function RevenueCell({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <div className={cn('bg-surface px-5 py-4', emphasize && 'sm:col-span-2 lg:col-span-1')}>
      <div className="t-caption text-ink-3">{label}</div>
      <div className={cn('mt-1 tabular-nums', emphasize ? 't-h3 text-ink' : 't-body-strong text-ink')}>
        {value}
      </div>
    </div>
  );
}
