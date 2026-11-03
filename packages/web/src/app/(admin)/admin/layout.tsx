'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import {
  BookOpen,
  ClipboardList,
  Compass,
  Disc3,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MicVocal,
  ScrollText,
  Shield,
  ShoppingBag,
  Users,
  Wallet,
  AudioLines,
  Wrench,
} from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/ui/Button';
import { ListSkeleton } from '@/components/states/States';
import { cn } from '@/utils/format';

const NAV: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  anyOf?: string[];
  staff?: boolean;
}[] = [
  { href: '/admin', label: 'داشبورد', icon: LayoutDashboard, exact: true, staff: true },
  { href: '/admin/users', label: 'کاربران', icon: Users, anyOf: ['user.manage', 'narrator.verify'] },
  { href: '/admin/books', label: 'کتاب و حقوق', icon: BookOpen, anyOf: ['book.manage', 'rights.manage'] },
  { href: '/admin/requests', label: 'درخواست‌ها', icon: ClipboardList, anyOf: ['request.manage'] },
  { href: '/admin/directions', label: 'جهت‌دهی', icon: Compass, anyOf: ['direction.manage'] },
  { href: '/admin/editions', label: 'نسخه‌ها', icon: Disc3, anyOf: ['edition.manage'] },
  { href: '/admin/calls', label: 'کستینگ', icon: MicVocal, anyOf: ['casting.evaluate', 'casting.finalize', 'edition.manage'] },
  { href: '/admin/review', label: 'بازبینی تولید', icon: Wrench, anyOf: ['episode.review', 'episode.publish'] },
  { href: '/admin/commerce', label: 'خرید و دسترسی', icon: ShoppingBag, anyOf: ['finance.read', 'entitlement.grant'] },
  { href: '/admin/finance', label: 'مالی', icon: Wallet, anyOf: ['finance.read', 'finance.operate'] },
  { href: '/admin/moderation', label: 'نظارت محتوا', icon: Megaphone, anyOf: ['moderation.act'] },
  { href: '/admin/media', label: 'پردازش رسانه', icon: AudioLines, anyOf: ['episode.review'] },
  { href: '/admin/events', label: 'رویدادها', icon: ScrollText, anyOf: ['audit.read'] },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, isLoading, logout, can } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (!user.isStaff) router.replace('/');
  }, [user, isLoading, pathname, router]);

  if (isLoading || !user?.isStaff) {
    return (
      <div className="page py-16">
        <ListSkeleton rows={4} />
      </div>
    );
  }

  const items = NAV.filter((n) => n.staff || (n.anyOf ?? []).some((p) => can(p)));

  return (
    <div className="min-h-screen bg-paper">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-5">
          <div className="flex items-center gap-4">
            <Logo />
            <span className="flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 t-caption-strong text-ink-2">
              <Shield size={13} />
              پنل مدیریت
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden t-caption text-ink-3 md:inline">{user.displayName}</span>
            <Button variant="ghost" size="S" href="/">
              سایت
            </Button>
            <Button variant="secondary" size="S" icon={LogOut} onClick={() => void logout()}>
              خروج
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1400px] items-start gap-0 md:gap-6 px-0 md:px-5">
        <aside className="sticky top-[4.25rem] z-20 my-4 hidden max-h-[calc(100vh-5.5rem)] w-56 shrink-0 overflow-y-auto rounded-2xl border border-line bg-surface py-3 shadow-sm md:block">
          <nav className="flex flex-col gap-0.5 px-2.5">
            {items.map((n) => {
              const active = n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(`${n.href}/`);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-3 py-2 t-label transition-colors',
                    active ? 'bg-ink text-inverse' : 'text-ink-2 hover:bg-sunken hover:text-ink',
                  )}
                >
                  <n.icon size={16} />
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="admin-dense min-w-0 flex-1 px-4 py-6 sm:px-5 md:px-0 md:py-8">
          <nav className="mb-5 flex gap-1 overflow-x-auto pb-1 md:hidden">
            {items.map((n) => {
              const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    'shrink-0 rounded-full px-3 py-1.5 t-caption-strong',
                    active ? 'bg-ink text-inverse' : 'border border-line bg-surface text-ink-2',
                  )}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
          {children}
        </div>
      </div>
    </div>
  );
}
