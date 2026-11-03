'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { TechnicalCheck } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { TextArea, TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import {
  APPLICATION_STATUS_LABEL,
  CALL_STATUS_LABEL,
  TECHNICAL_CHECK_LABEL,
  labelOf,
} from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  AdminSection,
  BackLink,
  ConfirmButton,
  KeyValue,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';
import { num } from '@/utils/format';

interface CallDetail {
  call: {
    id: string;
    editionId: string;
    status: string;
    slots: number;
    closesAt?: string;
  };
  edition?: { id: string; title: string; status: string };
  applications: {
    id: string;
    status: string;
    technicalCheck: string;
    pitch?: string | null;
    supportCount?: number;
    narrator?: { id: string; displayName: string };
    proposal?: { title?: string } | null;
  }[];
  decision?: { status?: string; publicSummary?: string | null } | null;
}

export default function AdminCallDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState('');
  const [closesAt, setClosesAt] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-call', id],
    queryFn: () => get<CallDetail>(`/admin/calls/${id}`),
    enabled: !!id,
  });

  const invalidate = () => void qc.invalidateQueries({ queryKey: ['admin-call', id] });

  const callAct = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      post(`/admin/calls/${id}/${path}`, body),
    onSuccess: () => {
      toast.success('فراخوان به‌روز شد');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const tech = useMutation({
    mutationFn: ({ appId, result }: { appId: string; result: TechnicalCheck }) =>
      post(`/admin/applications/${appId}/technical-check`, { result, note: feedback || undefined }),
    onSuccess: () => {
      toast.success('بررسی فنی ثبت شد');
      setFeedback('');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const decide = useMutation({
    mutationFn: ({
      appId,
      action,
    }: {
      appId: string;
      action: 'shortlist' | 'unshortlist' | 'reject';
    }) => post(`/admin/applications/${appId}/decision`, { action, feedback: feedback || undefined }),
    onSuccess: () => {
      toast.success('تصمیم ثبت شد');
      setFeedback('');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading) return <ListSkeleton rows={6} />;
  if (error) {
    return <ErrorBanner title="فراخوان یافت نشد" text={errorMessage(error)} onRetry={() => void refetch()} />;
  }
  if (!data) return null;

  return (
    <RequirePerm anyOf={['casting.evaluate', 'casting.finalize', 'edition.manage']}>
      <div className="flex flex-col gap-8">
        <div>
          <BackLink href="/admin/calls" label="کستینگ" />
          <AdminPageHeader
            title={data.edition?.title ?? 'فراخوان گویندگی'}
            description={`مهلت: ${faDate(data.call.closesAt)} · جایگاه: ${num(data.call.slots)}`}
            actions={
              <Button size="S" variant="ghost" href={`/admin/editions/${data.call.editionId}`}>
                نسخه
              </Button>
            }
          />
        </div>

        <KeyValue
          items={[
            { label: 'وضعیت', value: <StatusBadge label={labelOf(CALL_STATUS_LABEL, data.call.status)} tone="accent" /> },
            { label: 'تعداد درخواست', value: num(data.applications.length) },
            { label: 'تصمیم', value: data.decision?.status || 'هنوز نهایی نشده' },
          ]}
        />

        {can('edition.manage') && (
          <AdminSection title="عملیات فراخوان">
            <AdminCard className="flex flex-wrap items-end gap-2 p-4">
              <ConfirmButton label="بستن و ارزیابی" confirm="فراخوان بسته شود؟" onConfirm={() => callAct.mutate({ path: 'close' })} />
              <TextInput
                type="datetime-local"
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className="w-56"
              />
              <Button
                size="S"
                variant="secondary"
                onClick={() =>
                  callAct.mutate({ path: 'reopen', body: { closesAt: new Date(closesAt).toISOString() } })
                }
              >
                بازگشایی
              </Button>
              <ConfirmButton
                label="لغو فراخوان"
                confirm="فراخوان لغو شود؟"
                variant="dark"
                onConfirm={() => callAct.mutate({ path: 'cancel', body: { reason: 'لغو توسط مدیر' } })}
              />
            </AdminCard>
          </AdminSection>
        )}

        <AdminSection title="درخواست‌های گویندگی">
          <TextArea
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="یادداشت مشترک برای بررسی فنی / تصمیم"
            rows={2}
            className="mb-3"
          />
          <div className="flex flex-col gap-3">
            {data.applications.length === 0 && (
              <AdminCard className="p-6 text-center t-body text-ink-3">هنوز درخواستی ثبت نشده.</AdminCard>
            )}
            {data.applications.map((a) => (
              <AdminCard key={a.id} className="flex flex-col gap-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="t-h3 text-ink">{a.narrator?.displayName ?? 'گوینده'}</div>
                    <div className="t-caption text-ink-3">
                      حمایت: {num(a.supportCount ?? 0)}
                      {a.proposal?.title ? ` · ${a.proposal.title}` : ''}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <StatusBadge label={labelOf(APPLICATION_STATUS_LABEL, a.status)} />
                    <StatusBadge label={labelOf(TECHNICAL_CHECK_LABEL, a.technicalCheck)} tone="warn" />
                  </div>
                </div>
                {a.pitch && <p className="t-body text-ink-2 whitespace-pre-wrap">{a.pitch}</p>}
                {can('casting.evaluate') && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="S"
                      variant="secondary"
                      onClick={() => tech.mutate({ appId: a.id, result: TechnicalCheck.PASSED })}
                    >
                      قبول فنی
                    </Button>
                    <Button
                      size="S"
                      variant="secondary"
                      onClick={() => tech.mutate({ appId: a.id, result: TechnicalCheck.FAILED })}
                    >
                      رد فنی
                    </Button>
                    <Button size="S" onClick={() => decide.mutate({ appId: a.id, action: 'shortlist' })}>
                      لیست کوتاه
                    </Button>
                    <Button
                      size="S"
                      variant="ghost"
                      onClick={() => decide.mutate({ appId: a.id, action: 'unshortlist' })}
                    >
                      خروج از لیست
                    </Button>
                    <Button
                      size="S"
                      variant="dark"
                      onClick={() => decide.mutate({ appId: a.id, action: 'reject' })}
                    >
                      رد
                    </Button>
                    <Button size="S" variant="ghost" href={`/admin/users/${a.narrator?.id}`}>
                      پروفایل
                    </Button>
                  </div>
                )}
              </AdminCard>
            ))}
          </div>
        </AdminSection>

        {can('casting.finalize') && data.call.status === 'evaluating' && (
          <AdminSection title="نهایی‌سازی انتخاب">
            <AdminCard className="p-5">
              <p className="mb-3 t-body text-ink-3">
                برای نهایی‌سازی، از API رتبه‌بندی و picks استفاده می‌شود. فعلاً از صفحهٔ عمومی فراخوان یا
                finalize با picks استفاده کنید.
              </p>
              <Button size="S" variant="secondary" href={`/calls/${data.call.id}`}>
                مشاهدهٔ صفحهٔ عمومی
              </Button>
            </AdminCard>
          </AdminSection>
        )}
      </div>
    </RequirePerm>
  );
}
