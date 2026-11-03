'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, LogIn, Settings } from 'lucide-react';
import { NotificationCategory } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import type { Inbox, Notification } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Controls';
import { EmptyState, ListSkeleton } from '@/components/states/States';
import { ago, cn, num } from '@/utils/format';

type CatFilter = 'all' | NotificationCategory;

const CATEGORIES: { key: CatFilter; label: string }[] = [
  { key: 'all', label: 'همه' },
  { key: NotificationCategory.REQUESTS, label: 'درخواست‌ها' },
  { key: NotificationCategory.DIRECTION, label: 'شیوهٔ اجرا' },
  { key: NotificationCategory.CASTING, label: 'فراخوان و آزمون' },
  { key: NotificationCategory.EPISODES, label: 'فصل‌های تازه' },
  { key: NotificationCategory.COMMENTS, label: 'نظرها' },
  { key: NotificationCategory.PURCHASES, label: 'خرید و پرداخت' },
];

function notificationHref(link: Notification['link']): string | null {
  if (!link) return null;
  switch (link.type) {
    case 'edition':
      return `/editions/${link.id}`;
    case 'book':
      return `/books/${link.id}`;
    case 'call':
      return `/calls/${link.id}`;
    case 'direction':
      return `/directions/${link.id}`;
    case 'application':
      return `/applications/${link.id}`;
    case 'request':
      return link.parentId ? `/books/${link.parentId}` : `/request`;
    case 'narrator':
      return `/narrators/${link.id}`;
    case 'proposal':
      return `/proposals/${link.id}`;
    case 'episode':
      return link.parentId ? `/editions/${link.parentId}` : null;
    case 'purchase':
      return `/purchases/${link.id}`;
    default:
      return null;
  }
}

function groupItems(items: Notification[]) {
  const now = Date.now();
  const startToday = new Date();
  startToday.setHours(0, 0, 0, 0);
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const today: Notification[] = [];
  const week: Notification[] = [];
  const older: Notification[] = [];
  for (const n of items) {
    const t = new Date(n.createdAt).getTime();
    if (t >= startToday.getTime()) today.push(n);
    else if (t >= weekAgo) week.push(n);
    else older.push(n);
  }
  return { today, week, older };
}

export default function NotificationsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const [category, setCategory] = useState<CatFilter>('all');
  const qc = useQueryClient();
  const toast = useToast();
  const router = useRouter();

  const { data, isLoading } = useQuery({
    queryKey: ['inbox', category],
    queryFn: () => get<Inbox>('/me/notifications', category === 'all' ? undefined : { category }),
    enabled: !!user,
  });

  const readAll = useMutation({
    mutationFn: () => post('/me/notifications/read-all'),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['inbox'] });
      void qc.invalidateQueries({ queryKey: ['inbox-badge'] });
      toast.success('همهٔ اعلان‌ها خوانده شد');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const readOne = useMutation({
    mutationFn: (id: string) => post(`/me/notifications/${id}/read`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['inbox'] });
      void qc.invalidateQueries({ queryKey: ['inbox-badge'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const open = (n: Notification) => {
    if (!n.readAt) readOne.mutate(n.id);
    const href = notificationHref(n.link);
    if (href) router.push(href);
  };

  if (authLoading) {
    return (
      <div className="page py-10">
        <ListSkeleton rows={5} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="page py-14">
        <EmptyState
          icon={Bell}
          title="اعلان‌های شما اینجاست"
          text="برای دیدن به‌روزرسانی درخواست‌ها، فصل‌های تازه و فعالیت‌های جامعه وارد شوید."
          action={{
            label: 'ورود',
            icon: LogIn,
            href: `/login?next=${encodeURIComponent('/notifications')}`,
          }}
        />
      </div>
    );
  }

  const groups = data ? groupItems(data.items) : null;
  const unread = data?.unreadTotal ?? 0;

  return (
    <div className="page flex flex-col gap-8 py-10 lg:flex-row lg:items-start">
      <aside className="flex w-full shrink-0 flex-col gap-1 rounded-[14px] border border-line bg-surface p-3 lg:w-[240px]">
        {CATEGORIES.map((c) => {
          const count = c.key === 'all' ? data?.items.length : data?.totals[c.key];
          const unreadCat = c.key === 'all' ? unread : data?.unread[c.key];
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              className={cn(
                'flex items-center justify-between rounded-[10px] px-3 py-2.5 t-body text-start transition-colors',
                category === c.key
                  ? 'bg-sunken t-body-strong text-ink'
                  : 'text-ink-2 hover:bg-paper',
              )}
            >
              <span>{c.label}</span>
              <span className="flex items-center gap-2 t-caption text-ink-3">
                {unreadCat ? <span className="size-2 rounded-full bg-accent" aria-hidden /> : null}
                {count !== undefined && num(count)}
              </span>
            </button>
          );
        })}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="t-h1 text-ink">اعلان‌ها</h1>
            <p className="t-body text-ink-3">
              {unread ? `${num(unread)} اعلان خوانده‌نشده` : 'همه را خوانده‌اید'}
            </p>
          </div>
          {unread > 0 && (
            <Button
              variant="secondary"
              size="S"
              icon={Check}
              loading={readAll.isPending}
              onClick={() => readAll.mutate()}
            >
              علامت‌گذاری همه به‌عنوان خوانده‌شده
            </Button>
          )}
        </div>

        {isLoading || !data ? (
          <ListSkeleton rows={5} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="اعلانی نیست"
            text="وقتی چیزی در پروژه‌های دنبال‌شده یا خریدهایتان تغییر کند، اینجا می‌بینید."
          />
        ) : (
          <div className="flex flex-col gap-8">
            <Group title="امروز" items={groups!.today} onOpen={open} />
            <Group title="این هفته" items={groups!.week} onOpen={open} />
            <Group title="قدیمی‌تر" items={groups!.older} onOpen={open} />
          </div>
        )}

        <Card className="flex flex-col gap-3 p-5">
          <span className="flex items-center gap-2 t-h4 text-ink">
            <Settings size={18} />
            تنظیمات اعلان
          </span>
          <p className="t-caption text-ink-3">
            می‌توانید برای هر دسته مشخص کنید اعلان درون‌برنامه، پیامک یا ایمیل بیاید.
          </p>
          <Button variant="ghost" size="S" href="/account#notifications" className="self-start">
            مدیریت در حساب کاربری
          </Button>
        </Card>
      </div>
    </div>
  );
}

function Group({
  title,
  items,
  onOpen,
}: {
  title: string;
  items: Notification[];
  onOpen: (n: Notification) => void;
}) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <span className="t-overline text-ink-3">{title}</span>
      <div className="divide-y divide-line rounded-[14px] border border-line bg-surface">
        {items.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => onOpen(n)}
            className="flex w-full items-start gap-3 px-5 py-4 text-start hover:bg-paper"
          >
            {!n.readAt && (
              <span
                className="mt-2 size-2 shrink-0 rounded-full bg-accent"
                aria-label="خوانده‌نشده"
              />
            )}
            {n.readAt && <span className="mt-2 size-2 shrink-0" />}
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className={cn('t-body-strong', n.readAt ? 'text-ink-2' : 'text-ink')}>
                {n.title}
              </span>
              <span className="t-caption text-ink-3">{n.body}</span>
              <span className="t-caption text-ink-4">{ago(n.createdAt)}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
