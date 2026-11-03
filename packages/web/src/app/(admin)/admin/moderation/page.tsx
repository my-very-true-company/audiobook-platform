'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ModerationStatus } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import { MODERATED_TARGET_LABEL, MODERATION_STATUS_LABEL, labelOf } from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  AdminSection,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';

interface ReportRow {
  id: string;
  target: string;
  targetId: string;
  reporterId: string;
  reason: string;
  status: string;
  createdAt: string;
}

interface ActionRow {
  id: string;
  target: string;
  targetId: string;
  fromStatus: string;
  toStatus: string;
  reason?: string | null;
  actorId?: string | null;
  createdAt: string;
}

export default function ModerationAdminPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');

  const reports = useQuery({
    queryKey: ['admin-moderation-reports'],
    queryFn: () => get<ReportRow[]>('/admin/moderation/reports'),
  });

  const actions = useQuery({
    queryKey: ['admin-moderation-actions'],
    queryFn: () => get<ActionRow[]>('/admin/moderation/actions'),
  });

  const moderate = useMutation({
    mutationFn: ({
      target,
      id,
      status,
    }: {
      target: string;
      id: string;
      status: ModerationStatus;
    }) =>
      post(`/admin/moderation/${target}/${id}`, {
        status,
        reason: status === ModerationStatus.VISIBLE ? undefined : reason || 'اقدام نظارتی مدیر',
      }),
    onSuccess: () => {
      toast.success('وضعیت نظارت به‌روز شد');
      setReason('');
      void qc.invalidateQueries({ queryKey: ['admin-moderation-reports'] });
      void qc.invalidateQueries({ queryKey: ['admin-moderation-actions'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const resolve = useMutation({
    mutationFn: ({ target, id, dismissed }: { target: string; id: string; dismissed: boolean }) =>
      post(`/admin/moderation/${target}/${id}/resolve-reports`, { dismissed }),
    onSuccess: () => {
      toast.success('گزارش‌ها رسیدگی شدند');
      void qc.invalidateQueries({ queryKey: ['admin-moderation-reports'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <RequirePerm permission="moderation.act">
      <div className="flex flex-col gap-8">
        <AdminPageHeader
          title="نظارت محتوا"
          description="گزارش‌های باز کاربران و تاریخچهٔ اقدامات نظارتی."
        />

        <TextInput
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="دلیل اقدام نظارتی"
        />

        <AdminSection title="گزارش‌های باز">
          {reports.isLoading && <ListSkeleton rows={4} />}
          {reports.error && (
            <ErrorBanner
              title="گزارش‌ها بارگذاری نشدند"
              text={errorMessage(reports.error)}
              onRetry={() => void reports.refetch()}
            />
          )}
          {reports.data && (
            <div className="flex flex-col gap-3">
              {reports.data.length === 0 && (
                <AdminCard className="p-8 text-center t-body text-ink-3">گزارش بازی نیست.</AdminCard>
              )}
              {reports.data.map((r) => (
                <AdminCard key={r.id} className="flex flex-col gap-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="t-h3 text-ink">
                        {labelOf(MODERATED_TARGET_LABEL, r.target)} · {r.targetId.slice(0, 8)}
                      </div>
                      <p className="t-body text-ink-2 mt-1">{r.reason}</p>
                      <p className="t-caption text-ink-3 mt-1">{faDate(r.createdAt)}</p>
                    </div>
                    <StatusBadge label={r.status} tone="warn" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="S"
                      variant="secondary"
                      onClick={() =>
                        moderate.mutate({
                          target: r.target,
                          id: r.targetId,
                          status: ModerationStatus.HIDDEN,
                        })
                      }
                    >
                      پنهان‌سازی
                    </Button>
                    <Button
                      size="S"
                      variant="secondary"
                      onClick={() =>
                        moderate.mutate({
                          target: r.target,
                          id: r.targetId,
                          status: ModerationStatus.UNDER_REVIEW,
                        })
                      }
                    >
                      در بررسی
                    </Button>
                    <Button
                      size="S"
                      variant="dark"
                      onClick={() =>
                        moderate.mutate({
                          target: r.target,
                          id: r.targetId,
                          status: ModerationStatus.REMOVED,
                        })
                      }
                    >
                      حذف
                    </Button>
                    <Button
                      size="S"
                      onClick={() =>
                        moderate.mutate({
                          target: r.target,
                          id: r.targetId,
                          status: ModerationStatus.VISIBLE,
                        })
                      }
                    >
                      نمایان
                    </Button>
                    <Button
                      size="S"
                      variant="ghost"
                      onClick={() =>
                        resolve.mutate({ target: r.target, id: r.targetId, dismissed: false })
                      }
                    >
                      حل‌شده
                    </Button>
                    <Button
                      size="S"
                      variant="ghost"
                      onClick={() =>
                        resolve.mutate({ target: r.target, id: r.targetId, dismissed: true })
                      }
                    >
                      رد گزارش
                    </Button>
                  </div>
                </AdminCard>
              ))}
            </div>
          )}
        </AdminSection>

        <AdminSection title="اقدامات اخیر">
          {actions.isLoading && <ListSkeleton rows={3} />}
          {actions.data && (
            <AdminCard>
              {actions.data.length === 0 ? (
                <p className="p-5 t-body text-ink-3">اقدامی ثبت نشده.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {actions.data.slice(0, 50).map((a) => (
                    <li key={a.id} className="px-5 py-3">
                      <div className="t-body-strong text-ink">
                        {labelOf(MODERATED_TARGET_LABEL, a.target)} ·{' '}
                        {labelOf(MODERATION_STATUS_LABEL, a.fromStatus)} →{' '}
                        {labelOf(MODERATION_STATUS_LABEL, a.toStatus)}
                      </div>
                      <div className="t-caption text-ink-3">
                        {a.reason || '—'} · {faDate(a.createdAt)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </AdminCard>
          )}
        </AdminSection>
      </div>
    </RequirePerm>
  );
}
