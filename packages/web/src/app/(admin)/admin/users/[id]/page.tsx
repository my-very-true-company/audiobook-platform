'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ExternalLink, LogIn } from 'lucide-react';
import { UserRole, UserStatus } from '@nava/domain';
import { errorMessage, get, patch, post } from '@/lib/api';
import type { Me } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Sample } from '@/components/ui/Sample';
import { TextArea, TextInput } from '@/components/ui/Controls';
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

interface UserDetail {
  id: string;
  phone: string;
  displayName: string;
  avatarUrl?: string | null;
  roles: UserRole[];
  status: UserStatus;
  narratorStatus: string;
  moderationStatus?: string;
  createdAt: string;
  updatedAt?: string;
  lastLoginAt?: string | null;
  listener?: {
    stats: {
      creativeProposals: number;
      directionVotes: number;
      editionsListened: number;
      proposalsIncludedInBriefs: number;
    };
  };
  preferences?: {
    autoplayNext: boolean;
    resumeAcrossDevices: boolean;
    downloadOnWifiOnly: boolean;
    defaultSpeedPercent: number;
  };
  narrator?: {
    status: string;
    steps: { voiceSample: boolean; experience: boolean; identity: boolean };
    profile: {
      bio: string | null;
      headline: string | null;
      city: string | null;
      tags: string[];
      experience: string | null;
      voiceSampleAssetId: string | null;
      identityVerified: boolean;
      identityVerifiedAt?: string | null;
      platformVerified: boolean;
      reviewNote: string | null;
      samples?: { assetId: string; title: string; durationSec: number }[];
      submittedAt?: string | null;
      activatedAt?: string | null;
    };
  };
}

const STAFF_ROLES = [
  UserRole.ADMIN,
  UserRole.EDITOR,
  UserRole.REVIEWER,
  UserRole.FINANCE,
  UserRole.RIGHTS_MANAGER,
  UserRole.MODERATOR,
];

const PREF_LABEL: Record<string, string> = {
  autoplayNext: 'پخش خودکار فصل بعد',
  resumeAcrossDevices: 'ادامه روی همهٔ دستگاه‌ها',
  downloadOnWifiOnly: 'دانلود فقط با Wi‑Fi',
};

export default function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can, refresh, user: me } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [statusReason, setStatusReason] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-user', id],
    queryFn: () => get<UserDetail>(`/admin/users/${id}`),
    enabled: !!id && can('user.manage'),
  });

  const invalidate = () => void qc.invalidateQueries({ queryKey: ['admin-user', id] });

  const setRoles = useMutation({
    mutationFn: (roles: UserRole[]) => patch(`/admin/users/${id}/roles`, { roles }),
    onSuccess: () => {
      toast.success('نقش‌ها به‌روز شد');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const setStatus = useMutation({
    mutationFn: (status: UserStatus) =>
      patch(`/admin/users/${id}/status`, { status, reason: statusReason || 'تغییر وضعیت توسط مدیر' }),
    onSuccess: () => {
      toast.success('وضعیت کاربر به‌روز شد');
      setStatusReason('');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const decideNarrator = useMutation({
    mutationFn: (approve: boolean) =>
      post(`/admin/users/${id}/narrator-decision`, { approve, note: note || undefined }),
    onSuccess: () => {
      toast.success('تصمیم گویندگی ثبت شد');
      setNote('');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const flags = useMutation({
    mutationFn: (body: { identityVerified?: boolean; platformVerified?: boolean }) =>
      patch(`/admin/users/${id}/narrator-flags`, body),
    onSuccess: () => {
      toast.success('پرچم‌های گوینده به‌روز شد');
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const impersonate = useMutation({
    mutationFn: () => post<Me>(`/admin/users/${id}/impersonate`),
    onSuccess: async (profile) => {
      qc.clear();
      await refresh();
      toast.success(`وارد شدید به‌عنوان ${profile.displayName}`);
      router.push('/');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (isLoading) return <ListSkeleton rows={6} />;
  if (error) {
    return <ErrorBanner title="کاربر یافت نشد" text={errorMessage(error)} onRetry={() => void refetch()} />;
  }
  if (!data) return null;

  const toggleRole = (role: UserRole) => {
    const has = data.roles.includes(role);
    const next = has ? data.roles.filter((r) => r !== role) : [...data.roles, role];
    setRoles.mutate(next);
  };

  const np = data.narrator?.profile;
  const steps = data.narrator?.steps;
  const stats = data.listener?.stats;
  const isSelf = me?.id === data.id;
  const isActiveNarrator = data.narratorStatus === 'active';

  return (
    <RequirePerm permission="user.manage">
      <div className="flex flex-col gap-8">
        <div>
          <BackLink href="/admin/users" label="کاربران" />
          <div className="mt-3 flex flex-wrap items-start gap-4">
            <Avatar initials={initialsFor(data.displayName)} seed={data.id} src={data.avatarUrl} size={72} />
            <div className="min-w-0 flex-1">
              <AdminPageHeader
                title={data.displayName}
                description={data.phone}
                actions={
                  <div className="flex flex-wrap gap-2">
                    {isActiveNarrator && (
                      <Button size="S" variant="secondary" icon={ExternalLink} href={`/narrators/${data.id}`}>
                        پروفایل عمومی
                      </Button>
                    )}
                    {data.status === UserStatus.ACTIVE && !isSelf && (
                      <Button
                        size="S"
                        icon={LogIn}
                        loading={impersonate.isPending}
                        onClick={() => impersonate.mutate()}
                      >
                        ورود به‌عنوان این کاربر
                      </Button>
                    )}
                  </div>
                }
              />
            </div>
          </div>
        </div>

        <KeyValue
          items={[
            {
              label: 'وضعیت حساب',
              value: (
                <StatusBadge
                  label={labelOf(USER_STATUS_LABEL, data.status)}
                  tone={data.status === 'active' ? 'good' : 'bad'}
                />
              ),
            },
            {
              label: 'وضعیت گویندگی',
              value: (
                <StatusBadge
                  label={labelOf(NARRATOR_STATUS_LABEL, data.narratorStatus)}
                  tone={
                    data.narratorStatus === 'active'
                      ? 'good'
                      : data.narratorStatus === 'pending_verification'
                        ? 'warn'
                        : 'neutral'
                  }
                />
              ),
            },
            { label: 'نظارت محتوا', value: data.moderationStatus ?? '—' },
            { label: 'نقش‌ها', value: data.roles.map((r) => ROLE_LABEL[r] ?? r).join('، ') },
            { label: 'عضویت', value: faDate(data.createdAt) },
            { label: 'آخرین به‌روزرسانی', value: faDate(data.updatedAt) },
            { label: 'آخرین ورود', value: faDate(data.lastLoginAt) },
            { label: 'شناسه', value: <span dir="ltr" className="t-caption">{data.id}</span> },
          ]}
        />

        {stats && (
          <AdminSection title="فعالیت شنونده">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatBox label="نسخهٔ گوش‌داده" value={num(stats.editionsListened)} />
              <StatBox label="رأی شیوهٔ اجرا" value={num(stats.directionVotes)} />
              <StatBox label="پیشنهاد خلاقانه" value={num(stats.creativeProposals)} />
              <StatBox label="پیشنهاد در شرح نهایی" value={num(stats.proposalsIncludedInBriefs)} />
            </div>
          </AdminSection>
        )}

        {data.preferences && (
          <AdminSection title="ترجیحات گوش دادن">
            <AdminCard className="p-5">
              <KeyValue
                items={[
                  ...(['autoplayNext', 'resumeAcrossDevices', 'downloadOnWifiOnly'] as const).map(
                    (k) => ({
                      label: PREF_LABEL[k],
                      value: data.preferences![k] ? 'فعال' : 'غیرفعال',
                    }),
                  ),
                  {
                    label: 'سرعت پیش‌فرض',
                    value: `${(data.preferences.defaultSpeedPercent / 100).toLocaleString('fa-IR')} برابر`,
                  },
                ]}
              />
            </AdminCard>
          </AdminSection>
        )}

        <AdminSection title="نقش‌های ستادی">
          <AdminCard className="flex flex-col gap-3 p-4">
            <p className="t-caption text-ink-3">نقش شنونده همیشه فعال است. نقش‌های زیر اختیاری‌اند.</p>
            <div className="flex flex-wrap gap-2">
              {STAFF_ROLES.map((role) => {
                const on = data.roles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    disabled={setRoles.isPending}
                    onClick={() => toggleRole(role)}
                    className={`rounded-full px-3 py-1.5 t-caption-strong ${
                      on ? 'bg-ink text-inverse' : 'border border-line text-ink-2 hover:border-line-strong'
                    }`}
                  >
                    {ROLE_LABEL[role]}
                  </button>
                );
              })}
            </div>
          </AdminCard>
        </AdminSection>

        <AdminSection title="وضعیت حساب">
          <AdminCard className="flex flex-col gap-3 p-4">
            <TextInput
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="دلیل تغییر وضعیت"
            />
            <div className="flex flex-wrap gap-2">
              <ConfirmButton
                label="فعال"
                confirm="حساب فعال شود؟"
                disabled={data.status === UserStatus.ACTIVE || isSelf}
                loading={setStatus.isPending}
                onConfirm={() => setStatus.mutate(UserStatus.ACTIVE)}
              />
              <ConfirmButton
                label="تعلیق"
                confirm="حساب تعلیق شود؟ نشست‌های فعال باطل می‌شوند."
                disabled={data.status === UserStatus.SUSPENDED || isSelf}
                loading={setStatus.isPending}
                onConfirm={() => setStatus.mutate(UserStatus.SUSPENDED)}
              />
              <ConfirmButton
                label="مسدود"
                confirm="حساب مسدود شود؟"
                variant="dark"
                disabled={data.status === UserStatus.BANNED || isSelf}
                loading={setStatus.isPending}
                onConfirm={() => setStatus.mutate(UserStatus.BANNED)}
              />
            </div>
          </AdminCard>
        </AdminSection>

        {data.narrator && np && (
          <AdminSection title="پروفایل گوینده">
            <AdminCard className="flex flex-col gap-5 p-5">
              {steps && (
                <div className="grid gap-2 sm:grid-cols-3">
                  <StepPill label="نمونهٔ صدا" done={steps.voiceSample} />
                  <StepPill label="سوابق (≥۲۰ نویسه)" done={steps.experience} />
                  <StepPill label="تأیید هویت" done={steps.identity} />
                </div>
              )}

              <KeyValue
                items={[
                  { label: 'تیتر', value: np.headline || '—' },
                  { label: 'شهر', value: np.city || '—' },
                  {
                    label: 'برچسب‌ها',
                    value: np.tags?.length ? np.tags.join('، ') : '—',
                  },
                  {
                    label: 'تأیید هویت',
                    value: np.identityVerified
                      ? `بله${np.identityVerifiedAt ? ` · ${faDate(np.identityVerifiedAt)}` : ''}`
                      : 'خیر',
                  },
                  {
                    label: 'تأیید پلتفرم',
                    value: np.platformVerified ? 'بله' : 'خیر',
                  },
                  { label: 'ارسال برای بررسی', value: faDate(np.submittedAt) },
                  { label: 'فعال‌سازی', value: faDate(np.activatedAt) },
                ]}
              />

              {np.bio && (
                <div>
                  <div className="mb-1 t-caption text-ink-3">بیو</div>
                  <p className="whitespace-pre-wrap t-body text-ink-2">{np.bio}</p>
                </div>
              )}

              {np.experience && (
                <div>
                  <div className="mb-1 t-caption text-ink-3">سوابق و تجربه</div>
                  <p className="whitespace-pre-wrap t-body text-ink-2">{np.experience}</p>
                </div>
              )}

              {np.reviewNote && (
                <div className="rounded-[12px] bg-sunken px-4 py-3">
                  <div className="t-caption text-ink-3">یادداشت بررسی</div>
                  <p className="mt-1 t-body text-ink">{np.reviewNote}</p>
                </div>
              )}

              {np.voiceSampleAssetId && (
                <div className="flex flex-col gap-2">
                  <div className="t-caption text-ink-3">نمونهٔ صدای اصلی</div>
                  <Sample
                    sampleKey={np.voiceSampleAssetId}
                    grantPath={`/playback/assets/${np.voiceSampleAssetId}`}
                    durationSec={0}
                    title="نمونهٔ صدا"
                  />
                </div>
              )}

              {!!np.samples?.length && (
                <div className="flex flex-col gap-2">
                  <div className="t-caption text-ink-3">نمونه‌های عمومی پروفایل</div>
                  {np.samples.map((s) => (
                    <Sample
                      key={s.assetId}
                      sampleKey={s.assetId}
                      grantPath={`/playback/assets/${s.assetId}`}
                      durationSec={s.durationSec}
                      title={s.title}
                    />
                  ))}
                </div>
              )}

              {can('narrator.verify') && (
                <>
                  <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                    <Button
                      size="S"
                      variant="secondary"
                      loading={flags.isPending}
                      onClick={() => flags.mutate({ identityVerified: !np.identityVerified })}
                    >
                      {np.identityVerified ? 'لغو تأیید هویت' : 'تأیید هویت'}
                    </Button>
                    <Button
                      size="S"
                      variant="secondary"
                      loading={flags.isPending}
                      onClick={() => flags.mutate({ platformVerified: !np.platformVerified })}
                    >
                      {np.platformVerified ? 'لغو تأیید پلتفرم' : 'تأیید پلتفرم'}
                    </Button>
                  </div>
                  <TextArea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="یادداشت بررسی (اختیاری)"
                    rows={3}
                  />
                  <div className="flex flex-wrap gap-2">
                    <ConfirmButton
                      label="تأیید گوینده"
                      confirm="این کاربر به‌عنوان گوینده فعال شود؟ هویت باید تأیید شده باشد."
                      loading={decideNarrator.isPending}
                      onConfirm={() => decideNarrator.mutate(true)}
                    />
                    <ConfirmButton
                      label="رد / تعلیق"
                      confirm="گویندگی رد یا تعلیق شود؟"
                      variant="dark"
                      loading={decideNarrator.isPending}
                      onConfirm={() => decideNarrator.mutate(false)}
                    />
                  </div>
                </>
              )}
            </AdminCard>
          </AdminSection>
        )}
      </div>
    </RequirePerm>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <div className="t-caption text-ink-3">{label}</div>
      <div className="mt-1 t-h3 text-ink tabular-nums">{value}</div>
    </div>
  );
}

function StepPill({ label, done }: { label: string; done: boolean }) {
  return (
    <div
      className={`rounded-xl border px-3 py-2.5 t-caption-strong ${
        done ? 'border-published/30 bg-published-soft text-published' : 'border-line bg-sunken text-ink-3'
      }`}
    >
      {done ? '✓ ' : '○ '}
      {label}
    </div>
  );
}
