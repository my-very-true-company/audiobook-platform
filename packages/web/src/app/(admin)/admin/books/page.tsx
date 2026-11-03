'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, Search } from 'lucide-react';
import { RightsStatus } from '@nava/domain';
import { errorMessage, get } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { RIGHTS_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import {
  AdminPageHeader,
  AdminTable,
  AdminTableHead,
  FilterChip,
  FilterRow,
  RequirePerm,
  StatusBadge,
} from '@/components/admin/ui';
import { num } from '@/utils/format';

interface BookRow {
  id: string;
  title: string;
  author: string;
  rightsStatus: string;
  availability: string;
  language?: string;
  genres?: string[];
}

interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

function BooksAdmin() {
  const { can } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const page = Number(params.get('page') || '1');
  const rightsStatus = params.get('rightsStatus') || undefined;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-books', q, page, rightsStatus],
    queryFn: () =>
      get<Page<BookRow>>('/admin/books', { search: q || undefined, page, limit: 30, rightsStatus }),
  });

  const setRights = (value?: string) => {
    const sp = new URLSearchParams(params.toString());
    if (value) sp.set('rightsStatus', value);
    else sp.delete('rightsStatus');
    sp.delete('page');
    router.push(`/admin/books?${sp}`);
  };

  return (
    <RequirePerm anyOf={['book.manage', 'rights.manage']}>
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="کتاب و حقوق"
          description="کاتالوگ کتاب‌ها، وضعیت حقوق نشر و توافق‌نامه‌ها."
          actions={
            can('book.manage') ? (
              <Button size="S" icon={Plus} href="/admin/books/new">
                کتاب جدید
              </Button>
            ) : undefined
          }
        />

        <form
          className="flex max-w-xl gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(search.trim());
          }}
        >
          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی عنوان یا نویسنده"
            className="flex-1"
          />
          <Button type="submit" size="S" variant="secondary" icon={Search}>
            جستجو
          </Button>
        </form>

        <FilterRow>
          <FilterChip label="همه" active={!rightsStatus} onClick={() => setRights()} />
          {Object.values(RightsStatus).map((s) => (
            <FilterChip
              key={s}
              label={labelOf(RIGHTS_STATUS_LABEL, s)}
              active={rightsStatus === s}
              onClick={() => setRights(s)}
            />
          ))}
        </FilterRow>

        {isLoading && <ListSkeleton rows={6} />}
        {error && (
          <ErrorBanner title="کتاب‌ها بارگذاری نشدند" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <>
            <p className="t-caption text-ink-3">{num(data.total)} کتاب</p>
            <AdminTable>
              <table>
                <AdminTableHead cols={['عنوان', 'نویسنده', 'حقوق', 'دسترسی', '']} />
                <tbody>
                  {data.items.map((b) => (
                    <tr key={b.id}>
                      <td className="truncate">
                        <Link href={`/admin/books/${b.id}`} className="t-body-strong text-ink hover:underline">
                          {b.title}
                        </Link>
                      </td>
                      <td className="truncate t-body text-ink-2">{b.author}</td>
                      <td>
                        <StatusBadge label={labelOf(RIGHTS_STATUS_LABEL, b.rightsStatus)} />
                      </td>
                      <td className="truncate t-caption text-ink-3">{b.availability}</td>
                      <td>
                        <Button size="S" variant="ghost" href={`/admin/books/${b.id}`}>
                          جزئیات
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </AdminTable>
          </>
        )}
      </div>
    </RequirePerm>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <BooksAdmin />
    </Suspense>
  );
}
