'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { LogIn, Search } from 'lucide-react';
import { errorMessage, get, post } from '@/lib/api';
import type { Me } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { initialsFor } from '@/utils/people';
import { num } from '@/utils/format';
import {
  NARRATOR_STATUS_LABEL,
  ROLE_LABEL,
  USER_STATUS_LABEL,
  labelOf,
} from '@/components/admin/labels';
import {
  AdminPageHeader,
  AdminTable,
  AdminTableHead,
  FilterChip,
  FilterRow,
  RequirePerm,
  StatusBadge,
} from '@/components/admin/ui';

interface AdminUserRow {
  id: string;
  phone: string;
  displayName: string;
  roles: string[];
  status: string;
  narratorStatus: string;
  createdAt: string;
}

interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

function UsersAdmin() {
  const { can, user, refresh } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const [q, setQ] = useState(params.get('search') ?? '');
  const page = Number(params.get('page') || '1');
  const narratorStatus = params.get('narratorStatus') || undefined;
  const role = params.get('role') || undefined;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-users', q, page, narratorStatus, role],
    queryFn: () =>
      get<Page<AdminUserRow>>('/admin/users', {
        search: q || undefined,
        page,
        limit: 30,
        narratorStatus,
        role,
      }),
    enabled: can('user.manage') || can('narrator.verify'),
  });

  const pending = useQuery({
    queryKey: ['admin-pending-narrators'],
    queryFn: () => get<{ user: AdminUserRow }[]>('/admin/users/narrators/pending'),
    enabled: can('narrator.verify'),
  });

  const impersonate = useMutation({
    mutationFn: (id: string) => post<Me>(`/admin/users/${id}/impersonate`),
    onSuccess: async (profile) => {
      qc.clear();
      await refresh();
      toast.success(`وارد شدید به‌عنوان ${profile.displayName}`);
      router.push('/');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const setFilter = (key: string, value?: string) => {
    const sp = new URLSearchParams(params.toString());
    if (value) sp.set(key, value);
    else sp.delete(key);
    sp.delete('page');
    router.push(`/admin/users?${sp.toString()}`);
  };

  return (
    <RequirePerm anyOf={['user.manage', 'narrator.verify']}>
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="کاربران"
          description="جستجو، مدیریت نقش و وضعیت، تأیید گویندگان، و ورود به‌عنوان هر کاربر."
          actions={
            can('narrator.verify') && (pending.data?.length ?? 0) > 0 ? (
              <Button
                size="S"
                variant="secondary"
                onClick={() => setFilter('narratorStatus', 'pending_verification')}
              >
                {num(pending.data!.length)} گوینده در انتظار تأیید
              </Button>
            ) : undefined
          }
        />

        <form
          className="flex w-full max-w-xl gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(search.trim());
            setFilter('search', search.trim() || undefined);
          }}
        >
          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="نام یا شمارهٔ موبایل"
            className="flex-1"
          />
          <Button type="submit" variant="secondary" size="S" icon={Search}>
            جستجو
          </Button>
        </form>

        <FilterRow>
          <FilterChip label="همه" active={!narratorStatus && !role} onClick={() => { setFilter('narratorStatus'); setFilter('role'); }} />
          <FilterChip
            label="گوینده در انتظار"
            active={narratorStatus === 'pending_verification'}
            onClick={() => setFilter('narratorStatus', 'pending_verification')}
          />
          <FilterChip label="گوینده فعال" active={narratorStatus === 'active'} onClick={() => setFilter('narratorStatus', 'active')} />
          {(['admin', 'editor', 'reviewer', 'finance', 'moderator'] as const).map((r) => (
            <FilterChip key={r} label={ROLE_LABEL[r]} active={role === r} onClick={() => setFilter('role', r)} />
          ))}
        </FilterRow>

        {isLoading && <ListSkeleton rows={8} />}
        {error && (
          <ErrorBanner title="لیست کاربران بارگذاری نشد" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <>
            <p className="t-caption text-ink-3">{num(data.total)} کاربر</p>
            <AdminTable>
              <table>
                <AdminTableHead cols={['کاربر', 'نقش', 'گویندگی', 'وضعیت', '']} actionClassName="w-44" />
                <tbody>
                  {data.items.map((u) => {
                    const staffRoles = u.roles.filter((r) => r !== 'listener');
                    const isSelf = u.id === user?.id;
                    return (
                      <tr key={u.id}>
                        <td>
                          <Link href={`/admin/users/${u.id}`} className="flex min-w-0 items-center justify-center gap-3">
                            <Avatar initials={initialsFor(u.displayName)} seed={u.id} size={36} className="shrink-0" />
                            <span className="min-w-0 text-start">
                              <span className="block truncate t-body-strong text-ink">{u.displayName}</span>
                              <span className="block truncate t-caption text-ink-3" dir="ltr">
                                {u.phone}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="truncate t-caption text-ink-2">
                          {staffRoles.map((r) => ROLE_LABEL[r] ?? r).join('، ') || 'شنونده'}
                        </td>
                        <td>
                          <StatusBadge
                            label={labelOf(NARRATOR_STATUS_LABEL, u.narratorStatus)}
                            tone={u.narratorStatus === 'active' ? 'good' : u.narratorStatus === 'pending_verification' ? 'warn' : 'neutral'}
                          />
                        </td>
                        <td>
                          <StatusBadge
                            label={labelOf(USER_STATUS_LABEL, u.status)}
                            tone={u.status === 'active' ? 'good' : 'bad'}
                          />
                        </td>
                        <td>
                          <div className="inline-flex w-full flex-col items-center gap-1.5">
                            <Button variant="ghost" size="S" href={`/admin/users/${u.id}`} className="w-full max-w-[10.5rem]">
                              جزئیات
                            </Button>
                            {can('user.manage') && (
                              <Button
                                variant="secondary"
                                size="S"
                                icon={LogIn}
                                className="w-full max-w-[10.5rem]"
                                disabled={isSelf || u.status !== 'active' || impersonate.isPending}
                                loading={impersonate.isPending && impersonate.variables === u.id}
                                onClick={() => impersonate.mutate(u.id)}
                              >
                                ورود به‌عنوان
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </AdminTable>
            {data.total > data.limit && (
              <div className="flex justify-center gap-2">
                <Button
                  variant="ghost"
                  size="S"
                  disabled={page <= 1}
                  onClick={() => {
                    const sp = new URLSearchParams(params.toString());
                    sp.set('page', String(page - 1));
                    router.push(`/admin/users?${sp}`);
                  }}
                >
                  قبلی
                </Button>
                <span className="flex items-center t-caption text-ink-3">صفحه {num(page)}</span>
                <Button
                  variant="ghost"
                  size="S"
                  disabled={page * data.limit >= data.total}
                  onClick={() => {
                    const sp = new URLSearchParams(params.toString());
                    sp.set('page', String(page + 1));
                    router.push(`/admin/users?${sp}`);
                  }}
                >
                  بعدی
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </RequirePerm>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <UsersAdmin />
    </Suspense>
  );
}
