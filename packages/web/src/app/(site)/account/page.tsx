'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BookOpen,
  Check,
  CircleCheck,
  Headphones,
  Library,
  LogIn,
  LogOut,
  MicVocal,
  Shield,
  ShoppingBag,
  User,
} from 'lucide-react';
import { ImageKind, NarratorProfileStatus } from '@nava/domain';
import { errorMessage, get, patch, post } from '@/lib/api';
import type { Account, EditionCard } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card, Field, TextArea, TextInput } from '@/components/ui/Controls';
import { AudioUploadField } from '@/components/ui/AudioUpload';
import { ImageUploadField } from '@/components/ui/ImageUpload';
import { Sample } from '@/components/ui/Sample';
import { EmptyState, ErrorBanner, ListSkeleton } from '@/components/states/States';
import { cn, jMonthYear, num, toman } from '@/utils/format';

interface PurchaseRow {
  id: string;
  amount: number;
  status: string;
  paidAt: string | null;
  edition: EditionCard | null;
}

const SPEED_OPTIONS = [
  { value: 80, label: '۰٫۸ برابر' },
  { value: 100, label: 'عادی (۱ برابر)' },
  { value: 120, label: '۱٫۲ برابر' },
  { value: 150, label: '۱٫۵ برابر' },
  { value: 200, label: '۲ برابر' },
];

const NAV: { id: string; label: string; icon: typeof User; href?: string }[] = [
  { id: 'account', label: 'حساب', icon: User },
  { id: 'library', label: 'کتابخانه', icon: Library, href: '/library' },
  { id: 'notifications', label: 'اعلان‌ها', icon: Bell, href: '/notifications' },
  { id: 'purchases', label: 'خریدها', icon: ShoppingBag },
  { id: 'security', label: 'امنیت', icon: Shield },
  { id: 'narrator', label: 'حالت گوینده', icon: MicVocal },
];

const narratorStatusLabel: Record<NarratorProfileStatus, string> = {
  [NarratorProfileStatus.INACTIVE]: 'شنونده — گوینده فعال نیست',
  [NarratorProfileStatus.PENDING_VERIFICATION]: 'در انتظار تأیید نوا',
  [NarratorProfileStatus.ACTIVE]: 'گویندهٔ فعال',
  [NarratorProfileStatus.SUSPENDED]: 'حساب گوینده تعلیق شده',
};

export default function AccountPage() {
  const { user, isLoading: authLoading, logout } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['account'],
    queryFn: () => get<Account>('/me/account'),
    enabled: !!user,
  });

  const { data: purchases } = useQuery({
    queryKey: ['purchases'],
    queryFn: () => get<PurchaseRow[]>('/me/purchases'),
    enabled: !!user,
  });

  useEffect(() => {
    const hash = window.location.hash.replace('#', '');
    if (!hash) return;
    const el = document.getElementById(hash);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [data]);

  if (authLoading) {
    return (
      <div className="page py-10">
        <ListSkeleton rows={4} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="page py-14">
        <EmptyState
          icon={User}
          title="حساب کاربری"
          text="برای ویرایش پروفایل، تنظیمات گوش دادن و فعال‌سازی حالت گوینده وارد شوید."
          action={{
            label: 'ورود',
            icon: LogIn,
            href: `/login?next=${encodeURIComponent('/account')}`,
          }}
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page py-10">
        <ErrorBanner
          title="بارگذاری حساب ممکن نشد"
          text={errorMessage(error)}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="page py-10">
        <ListSkeleton rows={6} />
      </div>
    );
  }

  return (
    <div className="page flex flex-col gap-8 py-10 lg:flex-row lg:items-start">
      <AccountSidebar onLogout={() => void logout()} />
      <div className="flex min-w-0 flex-1 flex-col gap-8">
        <ProfileHeader account={data} />
        <RoleCards account={data} />
        <AccountFields account={data} />
        <PreferencesCard account={data} />
        <section id="purchases" className="scroll-mt-24 flex flex-col gap-4">
          <h2 className="t-h2 text-ink">خریدها</h2>
          {!purchases?.length ? (
            <EmptyState
              icon={ShoppingBag}
              title="خریدی ثبت نشده"
              text="نسخه‌های خریداری‌شده اینجا نمایش داده می‌شوند."
              className="py-8"
            />
          ) : (
            <div className="flex flex-col gap-2">
              {purchases.map((p) => (
                <Link
                  key={p.id}
                  href={p.edition ? `/editions/${p.edition.id}` : `/purchases/${p.id}`}
                  className="flex items-center justify-between rounded-[14px] border border-line bg-surface px-5 py-4 hover:bg-paper"
                >
                  <span className="flex flex-col gap-0.5">
                    <span className="t-body-strong text-ink">
                      {p.edition?.book.title ?? 'خرید'}
                    </span>
                    <span className="t-caption text-ink-3">{p.edition?.title}</span>
                  </span>
                  <span className="t-caption text-ink-3">
                    {p.paidAt ? jMonthYear(p.paidAt) : '—'} · {toman(p.amount)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
        <section id="security" className="scroll-mt-24">
          <Card className="flex flex-col gap-2 p-6">
            <h2 className="t-h4 text-ink">امنیت</h2>
            <p className="t-body text-ink-3">
              ورود با شمارهٔ موبایل و کد یک‌بارمصرف است. تغییر شماره و مدیریت نشست‌ها به‌زودی از
              همین بخش در دسترس خواهد بود.
            </p>
          </Card>
        </section>
        <NarratorCard account={data} />
        <section id="notifications" className="scroll-mt-24">
          <Card className="flex flex-col gap-2 p-6">
            <h2 className="t-h4 text-ink">ترجیحات اعلان</h2>
            <p className="t-body text-ink-3">
              دسته‌بندی اعلان‌ها (درخواست، فصل تازه، نظر و …) را از صفحهٔ اعلان‌ها یا API تنظیم
              کنید. به‌زودی رابط کامل اینجا اضافه می‌شود.
            </p>
            <Button variant="ghost" size="S" href="/notifications" className="self-start">
              رفتن به اعلان‌ها
            </Button>
          </Card>
        </section>
      </div>
    </div>
  );
}

function AccountSidebar({ onLogout }: { onLogout: () => void }) {
  return (
    <aside className="flex w-full shrink-0 flex-col gap-1 rounded-[14px] border border-line bg-surface p-3 lg:sticky lg:top-24 lg:w-[220px] lg:self-start">
      {NAV.map((item) =>
        item.href ? (
          <Link
            key={item.id}
            href={item.href}
            className="flex items-center gap-2 rounded-[10px] px-3 py-2.5 t-body text-ink-2 hover:bg-paper hover:text-ink"
          >
            <item.icon size={18} />
            {item.label}
          </Link>
        ) : (
          <a
            key={item.id}
            href={`#${item.id}`}
            className="flex items-center gap-2 rounded-[10px] px-3 py-2.5 t-body text-ink-2 hover:bg-paper hover:text-ink"
          >
            <item.icon size={18} />
            {item.label}
          </a>
        ),
      )}
      <span className="my-2 h-px bg-line" />
      <button
        type="button"
        onClick={onLogout}
        className="flex items-center gap-2 rounded-[10px] px-3 py-2.5 t-body text-unavailable hover:bg-paper"
      >
        <LogOut size={18} />
        خروج
      </button>
    </aside>
  );
}

function ProfileHeader({ account }: { account: Account }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.displayName);

  const save = useMutation({
    mutationFn: () => patch<Account>('/me/account', { displayName: name.trim() }),
    onSuccess: (res) => {
      void qc.setQueryData(['account'], res);
      void qc.invalidateQueries({ queryKey: ['me'] });
      toast.success('نام نمایشی به‌روز شد');
      setEditing(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div
      id="account"
      className="scroll-mt-24 flex flex-wrap items-center gap-5 rounded-[14px] border border-line bg-surface p-6"
    >
      <div className="flex flex-col items-center gap-2">
        <Avatar initials={account.initials} seed={account.id} src={account.avatarUrl} size={72} />
        <ImageUploadField
          kind={ImageKind.AVATAR}
          label="تغییر عکس"
          onReady={(res) => {
            void qc.setQueryData(['account'], (prev: Account | undefined) =>
              prev ? { ...prev, avatarUrl: res.url, avatarAssetId: res.id } : prev,
            );
            void qc.invalidateQueries({ queryKey: ['me'] });
            toast.success('عکس پروفایل به‌روز شد');
          }}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {editing ? (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="نام نمایشی" className="min-w-[240px] flex-1">
              <TextInput value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </Field>
            <Button size="S" loading={save.isPending} onClick={() => save.mutate()}>
              ذخیره
            </Button>
            <Button
              variant="ghost"
              size="S"
              onClick={() => {
                setEditing(false);
                setName(account.displayName);
              }}
            >
              انصراف
            </Button>
          </div>
        ) : (
          <>
            <h1 className="t-h1 text-ink">{account.displayName}</h1>
            <p className="t-caption text-ink-3">
              عضو از {jMonthYear(account.memberSince)}
              {account.phoneMasked ? ` · ${account.phoneMasked}` : ''}
            </p>
            {account.roles.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {account.roles.map((r) => (
                  <span
                    key={r}
                    className="rounded-full bg-sunken px-2.5 py-0.5 t-caption-strong text-ink-2"
                  >
                    {r === 'listener'
                      ? 'شنونده'
                      : r === 'admin'
                        ? 'مدیر'
                        : r === 'editor'
                          ? 'سردبیر'
                          : r === 'reviewer'
                            ? 'ناظر کیفی'
                            : r === 'finance'
                              ? 'مالی'
                              : r === 'rights_manager'
                                ? 'حقوق نشر'
                                : r === 'moderator'
                                  ? 'ناظر محتوا'
                                  : r}
                  </span>
                ))}
              </div>
            )}
            <Button
              variant="ghost"
              size="S"
              className="mt-2 self-start"
              onClick={() => setEditing(true)}
            >
              ویرایش نام
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function RoleCards({ account }: { account: Account }) {
  const s = account.listener.stats;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="flex flex-col gap-4 p-6">
        <span className="flex items-center gap-2 t-h4 text-ink">
          <Headphones size={20} />
          شنونده
        </span>
        <ul className="grid grid-cols-2 gap-3">
          <Stat label="نسخهٔ گوش‌داده" value={s.editionsListened} />
          <Stat label="رأی در شیوهٔ اجرا" value={s.directionVotes} />
          <Stat label="پیشنهاد خلاقانه" value={s.creativeProposals} />
          <Stat label="پیشنهاد در شرح نهایی" value={s.proposalsIncludedInBriefs} />
        </ul>
        <Button variant="secondary" size="S" icon={BookOpen} href="/library" className="self-start">
          کتابخانهٔ من
        </Button>
      </Card>
      <Card className="flex flex-col gap-3 p-6">
        <span className="flex items-center gap-2 t-h4 text-ink">
          <MicVocal size={20} />
          گوینده
        </span>
        <p className="t-body text-ink-3">{narratorStatusLabel[account.narrator.status]}</p>
        {account.narrator.profile.platformVerified && (
          <span className="self-start rounded-full bg-published-soft px-2.5 py-0.5 t-caption-strong text-published">
            تأییدشدهٔ نوا
          </span>
        )}
        {account.narrator.status === NarratorProfileStatus.ACTIVE && (
          <Button variant="secondary" size="S" href={`/narrators/${account.id}`} className="self-start">
            پروفایل عمومی گوینده
          </Button>
        )}
        {account.narrator.profile.reviewNote && (
          <p className="rounded-[10px] bg-sunken p-3 t-caption text-ink-2">
            {account.narrator.profile.reviewNote}
          </p>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <li className="flex flex-col gap-0.5 rounded-[10px] bg-paper p-3">
      <span className="t-caption text-ink-3">{label}</span>
      <span className="t-h3 text-ink">{num(value)}</span>
    </li>
  );
}

function AccountFields({ account }: { account: Account }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [displayName, setDisplayName] = useState(account.displayName);

  const save = useMutation({
    mutationFn: () => patch<Account>('/me/account', { displayName: displayName.trim() }),
    onSuccess: (res) => {
      void qc.setQueryData(['account'], res);
      void qc.invalidateQueries({ queryKey: ['me'] });
      toast.success('ذخیره شد');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Card className="flex flex-col gap-5 p-6">
      <h2 className="t-h4 text-ink">اطلاعات حساب</h2>
      <Field label="نام نمایشی">
        <TextInput value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </Field>
      <Field label="شمارهٔ موبایل" help="برای تغییر شماره با پشتیبانی تماس بگیرید.">
        <TextInput value={account.phoneMasked} readOnly className="bg-paper text-ink-3" />
      </Field>
      <Button
        size="S"
        loading={save.isPending}
        disabled={displayName.trim() === account.displayName}
        onClick={() => save.mutate()}
        className="self-start"
      >
        ذخیره تغییرات
      </Button>
    </Card>
  );
}

function PreferencesCard({ account }: { account: Account }) {
  const qc = useQueryClient();
  const toast = useToast();
  const prefs = account.preferences;

  const update = useMutation({
    mutationFn: (body: Partial<Account['preferences']>) =>
      patch<Account['preferences']>('/me/preferences', body),
    onSuccess: (_, body) => {
      void qc.setQueryData(['account'], (prev: Account | undefined) =>
        prev ? { ...prev, preferences: { ...prev.preferences, ...body } } : prev,
      );
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const toggle = (key: keyof Account['preferences'], value: boolean) =>
    update.mutate({ [key]: value });

  return (
    <Card className="flex flex-col gap-5 p-6">
      <h2 className="t-h4 text-ink">تنظیمات گوش دادن</h2>
      <PrefToggle
        label="پخش خودکار فصل بعد"
        checked={prefs.autoplayNext}
        onChange={(v) => toggle('autoplayNext', v)}
      />
      <PrefToggle
        label="ادامه از همان جا روی همهٔ دستگاه‌ها"
        checked={prefs.resumeAcrossDevices}
        onChange={(v) => toggle('resumeAcrossDevices', v)}
      />
      <PrefToggle
        label="دانلود فقط با Wi‑Fi"
        checked={prefs.downloadOnWifiOnly}
        onChange={(v) => toggle('downloadOnWifiOnly', v)}
      />
      <Field label="سرعت پیش‌فرض">
        <select
          value={prefs.defaultSpeedPercent}
          onChange={(e) => update.mutate({ defaultSpeedPercent: Number(e.target.value) })}
          className="rounded-[10px] border border-line-strong bg-surface px-4 py-3 t-body text-ink"
        >
          {SPEED_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
    </Card>
  );
}

function PrefToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span className="t-body text-ink-2">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-[18px] accent-accent"
      />
    </label>
  );
}

function NarratorCard({ account }: { account: Account }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { steps, status, profile } = account.narrator;
  const stepItems = [
    { key: 'voiceSample', label: 'نمونهٔ صدا (~۲ دقیقه)', done: steps.voiceSample },
    { key: 'experience', label: 'سوابق و تجربه', done: steps.experience },
    { key: 'identity', label: 'تأیید هویت', done: steps.identity },
  ] as const;
  const ready = steps.voiceSample && steps.experience && steps.identity;
  const canSubmit =
    status === NarratorProfileStatus.INACTIVE && steps.voiceSample && steps.experience;
  const editable = status !== NarratorProfileStatus.PENDING_VERIFICATION;

  const submit = useMutation({
    mutationFn: () => post('/me/narrator-profile/submit'),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['account'] });
      void qc.invalidateQueries({ queryKey: ['me'] });
      toast.success('درخواست فعال‌سازی گوینده ارسال شد');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const patchProfile = useMutation({
    mutationFn: (body: {
      headline?: string;
      bio?: string;
      city?: string;
      experience?: string;
      tags?: string[];
    }) => patch('/me/narrator-profile', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['account'] });
      toast.success('پروفایل گوینده ذخیره شد');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const [headline, setHeadline] = useState(profile.headline ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [city, setCity] = useState(profile.city ?? '');
  const [experience, setExperience] = useState(profile.experience ?? '');
  const [tagsText, setTagsText] = useState((profile.tags ?? []).join('، '));

  const parseTags = () =>
    tagsText
      .split(/[,،]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);

  return (
    <section id="narrator" className="scroll-mt-24">
      <Card className="flex flex-col gap-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="t-h2 text-ink">حالت گوینده</h2>
            <p className="mt-1 t-body text-ink-3">{narratorStatusLabel[status]}</p>
          </div>
          {status === NarratorProfileStatus.ACTIVE && (
            <div className="flex flex-wrap gap-2">
              <Button size="S" variant="secondary" href={`/narrators/${account.id}`}>
                پروفایل عمومی
              </Button>
              <Button size="S" icon={MicVocal} href="/studio">
                استودیو
              </Button>
            </div>
          )}
        </div>

        {(profile.submittedAt || profile.activatedAt || profile.identityVerifiedAt) && (
          <ul className="grid gap-2 sm:grid-cols-3">
            {profile.submittedAt && (
              <li className="rounded-[10px] bg-paper px-3 py-2">
                <div className="t-caption text-ink-3">ارسال برای بررسی</div>
                <div className="t-caption-strong text-ink">{jMonthYear(profile.submittedAt)}</div>
              </li>
            )}
            {profile.activatedAt && (
              <li className="rounded-[10px] bg-paper px-3 py-2">
                <div className="t-caption text-ink-3">فعال‌سازی</div>
                <div className="t-caption-strong text-ink">{jMonthYear(profile.activatedAt)}</div>
              </li>
            )}
            {profile.identityVerifiedAt && (
              <li className="rounded-[10px] bg-paper px-3 py-2">
                <div className="t-caption text-ink-3">تأیید هویت</div>
                <div className="t-caption-strong text-ink">{jMonthYear(profile.identityVerifiedAt)}</div>
              </li>
            )}
          </ul>
        )}

        <ol className="flex flex-col gap-3">
          {stepItems.map((s) => (
            <li
              key={s.key}
              className="flex items-center gap-3 rounded-[10px] border border-line px-4 py-3"
            >
              <span
                className={cn(
                  'flex size-6 items-center justify-center rounded-full',
                  s.done ? 'bg-published text-inverse' : 'border border-line-strong text-ink-3',
                )}
              >
                {s.done ? <Check size={14} /> : null}
              </span>
              <span className={cn('t-body', s.done ? 'text-ink' : 'text-ink-3')}>{s.label}</span>
            </li>
          ))}
        </ol>

        {profile.voiceSampleAssetId && (
          <Sample
            sampleKey={profile.voiceSampleAssetId}
            grantPath={`/playback/assets/${profile.voiceSampleAssetId}`}
            durationSec={0}
            title="نمونهٔ صدای شما"
          />
        )}

        {editable && (
          <div className="flex flex-col gap-2 rounded-[10px] border border-line bg-paper p-4">
            <span className="t-body-strong text-ink">
              {profile.voiceSampleAssetId ? 'جایگزینی نمونهٔ صدا' : 'آپلود نمونهٔ صدا (~۲ دقیقه)'}
            </span>
            <AudioUploadField
              purpose="voice_sample"
              label="انتخاب فایل نمونه"
              onReady={async (r) => {
                await patch('/me/narrator-profile', { voiceSampleAssetId: r.assetId });
                void qc.invalidateQueries({ queryKey: ['account'] });
                toast.success('نمونهٔ صدا ذخیره شد');
              }}
            />
          </div>
        )}

        {!!profile.samples?.length && (
          <div className="flex flex-col gap-2">
            <span className="t-caption-strong text-ink-3">نمونه‌های عمومی</span>
            {profile.samples.map((s) => (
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

        {profile.reviewNote && (
          <p className="rounded-[10px] bg-sunken p-3 t-caption text-ink-2">{profile.reviewNote}</p>
        )}

        {status === NarratorProfileStatus.PENDING_VERIFICATION ? (
          <span className="flex items-center gap-2 t-body-strong text-selection">
            <CircleCheck size={18} />
            درخواست شما در صف بررسی است
            {!steps.identity && ' — تأیید هویت هنوز توسط تیم انجام نشده است.'}
          </span>
        ) : editable ? (
          <>
            {status === NarratorProfileStatus.INACTIVE && (
              <p className="t-body text-ink-3">
                با همان حساب می‌توانید شنونده بمانید و برای پروژه‌ها آزمون بدهید. نمونهٔ صدا و سوابق
                برای ارسال به تأیید نوا لازم است؛ تأیید هویت را تیم انجام می‌دهد.
              </p>
            )}
            <Field label="تیتر کوتاه (اختیاری)">
              <TextInput
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="مثلاً: راوی رمان و درام"
              />
            </Field>
            <Field label="شهر (اختیاری)">
              <TextInput value={city} onChange={(e) => setCity(e.target.value)} />
            </Field>
            <Field label="برچسب‌ها" help="با ویرگول جدا کنید؛ حداکثر ۸ مورد">
              <TextInput
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="صدای بم، اجرای نمایشی، ادبیات روس"
              />
            </Field>
            <Field label="بیو (اختیاری)">
              <TextArea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="چند جمله دربارهٔ سبک و تجربه"
              />
            </Field>
            <Field label="سوابق و تجربه" help="دست‌کم ۲۰ نویسه برای تکمیل مرحلهٔ ارزیابی.">
              <TextArea
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                rows={4}
                maxLength={3000}
              />
            </Field>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="secondary"
                size="S"
                loading={patchProfile.isPending}
                onClick={() =>
                  patchProfile.mutate({
                    headline: headline.trim() || undefined,
                    bio: bio.trim() || undefined,
                    city: city.trim() || undefined,
                    experience: experience.trim() || undefined,
                    tags: parseTags(),
                  })
                }
              >
                ذخیره پروفایل
              </Button>
              {status === NarratorProfileStatus.INACTIVE && (
                <Button
                  loading={submit.isPending}
                  disabled={!canSubmit}
                  onClick={() => submit.mutate()}
                  title={!canSubmit ? 'ابتدا نمونه صدا و تجربه را تکمیل کنید' : undefined}
                >
                  {ready ? 'ارسال برای فعال‌سازی' : 'فعال‌سازی گوینده'}
                </Button>
              )}
            </div>
          </>
        ) : null}
      </Card>
    </section>
  );
}
