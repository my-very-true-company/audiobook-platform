'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Bell, MicVocal, Shield } from 'lucide-react';
import { useState } from 'react';
import { get } from '@/lib/api';
import type { Inbox } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { SearchBox } from '@/components/ui/Controls';
import { cn } from '@/utils/format';
import { Logo } from './Logo';

const NAV = [
  {
    href: '/',
    label: 'کشف',
    match: (p: string) =>
      p === '/' || p.startsWith('/search') || p.startsWith('/books') || p.startsWith('/editions'),
  },
  {
    href: '/request',
    label: 'درخواست کتاب',
    match: (p: string) => p.startsWith('/request') || p.startsWith('/directions'),
  },
  {
    href: '/projects',
    label: 'پروژه‌ها',
    match: (p: string) =>
      p.startsWith('/projects') || p.startsWith('/calls') || p.startsWith('/applications'),
  },
  { href: '/library', label: 'کتابخانه', match: (p: string) => p.startsWith('/library') },
];

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isNarrator } = useAuth();
  const [q, setQ] = useState('');
  const { data: inbox } = useQuery({
    queryKey: ['inbox-badge'],
    queryFn: () => get<Inbox>('/me/notifications'),
    enabled: !!user,
    refetchInterval: 60_000,
  });

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface">
      <div className="page flex h-[72px] items-center justify-between gap-8">
        <div className="flex items-center gap-10">
          <Logo />
          <nav className="hidden h-[72px] items-stretch gap-7 md:flex">
            {NAV.map((n) => {
              const active = n.match(pathname);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    'flex items-center border-b-2 pt-0.5 t-label transition-colors',
                    active
                      ? 'border-accent text-ink'
                      : 'border-transparent text-ink-2 hover:text-ink',
                  )}
                >
                  {n.label}
                </Link>
              );
            })}
            {user?.isStaff && (
              <Link
                href="/admin"
                className={cn(
                  'flex items-center gap-1.5 border-b-2 pt-0.5 t-label transition-colors',
                  pathname.startsWith('/admin')
                    ? 'border-accent text-ink'
                    : 'border-transparent text-ink-2 hover:text-ink',
                )}
              >
                <Shield size={15} />
                مدیریت
              </Link>
            )}
          </nav>
        </div>

        <form
          className="hidden w-[380px] lg:block"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <SearchBox
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجوی کتاب، نویسنده یا گوینده…"
          />
        </form>

        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="S"
            icon={MicVocal}
            href={isNarrator ? '/studio' : user ? '/account#narrator' : '/for-narrators'}
          >
            {isNarrator ? 'حالت گوینده' : 'برای گویندگان'}
          </Button>
          {user ? (
            <>
              <Link
                href="/notifications"
                className="relative flex size-10 items-center justify-center rounded-[10px] text-ink-2 hover:bg-sunken"
                aria-label="اعلان‌ها"
              >
                <Bell size={20} />
                {!!inbox?.unreadTotal && (
                  <span className="absolute top-[9px] left-[8px] size-2 rounded-full border-[1.5px] border-surface bg-accent" />
                )}
              </Link>
              <Link href="/account" aria-label="حساب کاربری">
                <Avatar initials={user.initials} seed={user.id} src={user.avatarUrl} size={32} />
              </Link>
            </>
          ) : (
            <Button variant="dark" size="S" href={`/login?next=${encodeURIComponent(pathname)}`}>
              ورود
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
