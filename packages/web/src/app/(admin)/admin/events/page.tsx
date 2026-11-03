'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage, get } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import {
  AdminCard,
  AdminPageHeader,
  RequirePerm,
  faDate,
} from '@/components/admin/ui';

interface EventRow {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  actorId: string | null;
  occurredAt: string;
}

export default function EventsAdminPage() {
  const [type, setType] = useState('');
  const [applied, setApplied] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-events', applied],
    queryFn: () =>
      get<EventRow[]>('/admin/events', {
        type: applied || undefined,
        limit: 300,
      }),
  });

  return (
    <RequirePerm permission="audit.read">
      <div className="flex flex-col gap-6">
        <AdminPageHeader
          title="رویدادهای دامنه"
          description="لاگ حسابرسی رویدادهای سیستم برای پیگیری و دیباگ."
        />

        <form
          className="flex max-w-xl gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(type.trim());
          }}
        >
          <TextInput
            value={type}
            onChange={(e) => setType(e.target.value)}
            placeholder="فیلتر نوع (مثلاً AudiobookPurchased یا چندتایی با کاما)"
            className="flex-1"
            dir="ltr"
          />
          <Button type="submit" size="S" variant="secondary">
            اعمال
          </Button>
        </form>

        {isLoading && <ListSkeleton rows={8} />}
        {error && (
          <ErrorBanner title="رویدادها بارگذاری نشدند" text={errorMessage(error)} onRetry={() => void refetch()} />
        )}

        {data && (
          <AdminCard>
            {data.length === 0 ? (
              <p className="p-5 t-body text-ink-3">رویدادی نیست.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.map((e) => (
                  <li key={e.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="t-body-strong text-ink">{e.type}</span>
                      <span className="t-caption text-ink-3" dir="ltr">
                        {faDate(e.occurredAt)}
                      </span>
                    </div>
                    <pre className="mt-2 overflow-x-auto rounded-[10px] bg-paper p-3 t-caption text-ink-2" dir="ltr">
                      {JSON.stringify(e.payload, null, 2)}
                    </pre>
                    {e.actorId && (
                      <div className="mt-1 t-caption text-ink-3" dir="ltr">
                        actor: {e.actorId}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        )}
      </div>
    </RequirePerm>
  );
}
