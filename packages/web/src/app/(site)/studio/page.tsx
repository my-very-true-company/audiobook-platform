'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MicVocal, TrendingUp } from 'lucide-react';
import { ApplicationStatus } from '@nava/domain';
import { errorMessage, get } from '@/lib/api';
import type { StudioOverview } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { Cover } from '@/components/ui/Cover';
import { StageBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Progress } from '@/components/ui/Progress';
import { EmptyState, ErrorBanner, ListSkeleton, Skeleton } from '@/components/states/States';
import { dec, jMonthYear, millionToman, num, percent } from '@/utils/format';

export default function StudioOverviewPage() {
  const { requireLogin, isLoading: authLoading, isNarrator } = useAuth();
  useEffect(() => {
    requireLogin();
  }, [requireLogin]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['studio-overview'],
    queryFn: () => get<StudioOverview>('/studio/overview'),
    enabled: !authLoading,
  });

  if (authLoading || isLoading) return <StudioSkeleton />;
  if (error)
    return (
      <div className="page py-16">
        <ErrorBanner
          title="استودیو در دسترس نیست"
          text={errorMessage(error)}
          onRetry={() => void refetch()}
        />
      </div>
    );
  if (!data) return null;

  const maxRevenue = Math.max(...data.revenueByMonth.map((m) => m.amount), 1);

  return (
    <div className="page flex flex-col gap-10 py-8 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-[32px] font-extrabold text-ink">استودیوی {data.displayName}</h1>
          <p className="t-body text-ink-3">
            {num(data.counts.activeProductions)} تولید فعال ·{' '}
            {num(data.counts.competingApplications)} پیشنهاد در رقابت
          </p>
          {!isNarrator && (
            <p className="t-caption text-accent">
              برای آپلود فصل‌ها، پروفایل گوینده را تکمیل کنید.
            </p>
          )}
        </div>
        <Button variant="secondary" size="S" href="/account#narrator">
          تنظیمات گوینده
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="اعتبار جامعه" value={num(data.kpis.communityCredit)} />
        <Kpi
          label="امتیاز شنوندگان"
          value={data.kpis.ratingAverage ? dec(data.kpis.ratingAverage) : '—'}
        />
        <Kpi
          label="شنوندگان این ماه"
          value={num(data.kpis.listenersThisMonth)}
          delta={data.kpis.listenersGrowthPercent}
        />
        <Kpi
          label="درآمد این ماه"
          value={`${millionToman(data.kpis.revenueThisMonth)} م‌ت`}
          delta={data.kpis.revenueGrowthPercent}
        />
      </div>

      <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
        <span className="t-h4 text-ink">درآمد ماهانه (تومان)</span>
        {data.revenueByMonth.length ? (
          <div className="flex h-40 items-end gap-2">
            {data.revenueByMonth.map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full rounded-t bg-accent"
                  style={{ height: `${Math.max(8, (m.amount / maxRevenue) * 100)}%` }}
                  title={millionToman(m.amount)}
                />
                <span className="t-caption text-ink-4">{jMonthYear(m.month)}</span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={TrendingUp} title="هنوز درآمدی ثبت نشده" />
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="t-h2 text-ink">تولیدهای فعال</h2>
        {data.productions.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {data.productions.map((p) => (
              <Link
                key={p.id}
                href={`/studio/editions/${p.id}`}
                className="flex gap-4 rounded-[14px] border border-line bg-surface p-4 hover:border-line-strong"
              >
                <Cover title={p.book.title} tone={p.book.coverTone} size="S" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <StageBadge stage={p.stage} className="self-start" />
                  <span className="t-body-strong text-ink">{p.book.title}</span>
                  <span className="t-caption text-ink-3">{p.role ?? 'گوینده'}</span>
                  <Progress value={p.progress.percentPublished / 100} />
                  {p.nextDue && (
                    <span className="t-caption text-ink-3">
                      فصل {num(p.nextDue.number)}: {p.nextDue.title}
                      {p.nextDue.dueDate && ` · ${jMonthYear(p.nextDue.dueDate)}`}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={MicVocal}
            title="تولید فعالی ندارید"
            text="پس از انتخاب در فراخوان، پروژه‌ها اینجا ظاهر می‌شوند."
          />
        )}
      </section>

      {data.applications.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="t-h2 text-ink">پیشنهادهای شما</h2>
          <div className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface p-4">
            {data.applications.map((a) => (
              <Link
                key={a.id}
                href={`/applications/${a.id}`}
                className="flex items-center justify-between border-b border-line py-3 last:border-b-0"
              >
                <span className="t-body-strong text-ink">{a.edition?.book.title ?? 'پروژه'}</span>
                <span className="t-caption text-ink-3">
                  {[
                    ApplicationStatus.UNDER_REVIEW,
                    ApplicationStatus.SHORTLISTED,
                    ApplicationStatus.SUBMITTED,
                  ].includes(a.status)
                    ? `${num(a.supportCount)} حمایت`
                    : a.status}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {data.recommendedCalls.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="t-h2 text-ink">فراخوان‌های پیشنهادی</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {data.recommendedCalls.map((c) => (
              <div
                key={c.id}
                className="flex gap-3 rounded-[14px] border border-line bg-surface p-4"
              >
                {c.edition && (
                  <Cover title={c.edition.book.title} tone={c.edition.book.coverTone} size="XS" />
                )}
                <div className="flex flex-1 flex-col gap-1">
                  <span className="t-body-strong">{c.edition?.book.title}</span>
                  <span className="t-caption text-ink-3">
                    {num(c.daysLeft)} روز مانده · {num(c.applicants)} شرکت‌کننده
                  </span>
                  <Button
                    variant="ghost"
                    size="S"
                    icon={ArrowLeft}
                    href={`/calls/${c.id}`}
                    className="self-start"
                  >
                    مشاهدهٔ فراخوان
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Kpi({ label, value, delta }: { label: string; value: string; delta?: number | null }) {
  return (
    <div className="flex flex-col gap-1 rounded-[14px] border border-line bg-surface p-4">
      <span className="t-caption text-ink-3">{label}</span>
      <span className="text-[28px] font-extrabold text-ink">{value}</span>
      {delta != null && (
        <span className="flex items-center gap-1 t-caption text-ink-3">
          <TrendingUp size={14} className={delta >= 0 ? 'text-selected' : 'text-unavailable'} />
          {percent(Math.abs(Math.round(delta)))} نسبت به ماه قبل
        </span>
      )}
    </div>
  );
}

function StudioSkeleton() {
  return (
    <div className="page flex flex-col gap-6 py-8">
      <Skeleton className="h-10 w-64" />
      <div className="grid grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-[14px]" />
        ))}
      </div>
      <ListSkeleton rows={3} />
    </div>
  );
}
