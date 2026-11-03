'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { ArrowRight, KeyRound, Smartphone } from 'lucide-react';
import { errorMessage, get, post } from '@/lib/api';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Controls';
import { Avatar } from '@/components/ui/Avatar';
import { initialsFor } from '@/utils/people';
import { cn } from '@/utils/format';

const OTP_LENGTH = 5;

function onlyDigits(raw: string) {
  return raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
}

interface Persona {
  id: string;
  displayName: string;
  roles: string[];
  narratorStatus: string;
  phone: string;
}

const ROLE_LABEL: Record<string, string> = {
  admin: 'مدیر',
  editor: 'سردبیر',
  reviewer: 'ناظر کیفی',
  finance: 'مالی',
  rights_manager: 'حقوق نشر',
  moderator: 'ناظر محتوا',
};

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next') || '/';
  const qc = useQueryClient();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // local development only (API hides these in production)
  const { data: personas } = useQuery({
    queryKey: ['personas'],
    queryFn: () => get<Persona[]>('/auth/dev/personas').catch(() => null),
    retry: false,
  });

  const done = async () => {
    await qc.invalidateQueries();
    router.replace(next);
  };

  const requestCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ isNewUser: boolean }>('/auth/otp/request', { phone });
      setIsNew(r.isNewUser);
      setStep('code');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      await post('/auth/otp/verify', { phone, code, displayName: isNew ? name : undefined });
      await done();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-12">
      <div className="flex w-full max-w-[420px] flex-col gap-6 rounded-3xl border border-line bg-surface p-8">
        <Logo />
        <div className="flex flex-col gap-1">
          <h1 className="t-h2 text-ink">ورود یا ثبت‌نام</h1>
          <p className="t-body text-ink-3">یک حساب برای شنیدن، درخواست و — اگر خواستید — گویندگی.</p>
        </div>

        {step === 'phone' ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void requestCode();
            }}
          >
            <Field label="شمارهٔ موبایل" error={error} help="کد ورود با پیامک ارسال می‌شود.">
              <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="۰۹۱۲ ۳۴۵ ۶۷۸۹" inputMode="tel" dir="ltr" className="text-left" autoFocus />
            </Field>
            <Button type="submit" icon={Smartphone} loading={busy} disabled={phone.length < 10}>
              دریافت کد
            </Button>
          </form>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
          >
            {isNew && (
              <Field label="نام و نام خانوادگی" help="در نظرها و پیشنهادها نمایش داده می‌شود.">
                <TextInput value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            )}
            <Field label="کد ورود" error={error} help={`کد به ${phone} پیامک شد.`}>
              <OtpBoxes value={code} onChange={setCode} disabled={busy} autoFocus />
            </Field>
            <Button type="submit" icon={KeyRound} loading={busy} disabled={code.length < OTP_LENGTH}>
              ورود
            </Button>
            <Button variant="ghost" size="S" icon={ArrowRight} onClick={() => setStep('phone')}>
              تغییر شماره
            </Button>
          </form>
        )}

        {personas && personas.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <span className="t-overline text-ink-3">حالت توسعه — ورود سریع با حساب‌های نمونه</span>
            <div className="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto">
              {personas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await post('/auth/dev/login-as', { userId: p.id });
                      await done();
                    } catch (e) {
                      setError(errorMessage(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                  disabled={busy}
                  className="flex items-center gap-3 rounded-[10px] px-2 py-2 text-start hover:bg-paper disabled:opacity-50"
                >
                  <Avatar initials={initialsFor(p.displayName)} seed={p.id} size={32} />
                  <span className="flex flex-1 flex-col">
                    <span className="t-body-strong text-ink">{p.displayName}</span>
                    <span className="t-caption text-ink-3">
                      {[
                        ...p.roles.filter((r) => r !== 'listener').map((r) => ROLE_LABEL[r] ?? r),
                        p.narratorStatus === 'active' ? 'گوینده' : 'شنونده',
                      ].join(' · ')}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** One square per digit; supports paste and keyboard navigation. */
function OtpBoxes({
  value,
  onChange,
  disabled,
  autoFocus,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? '');

  const focusAt = (i: number) => {
    const el = refs.current[Math.max(0, Math.min(OTP_LENGTH - 1, i))];
    el?.focus();
    el?.select();
  };

  const apply = (next: string, focusIndex?: number) => {
    const cleaned = onlyDigits(next).slice(0, OTP_LENGTH);
    onChange(cleaned);
    if (focusIndex !== undefined) focusAt(focusIndex);
  };

  const slots = () => Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? '');

  const onBoxChange = (index: number, raw: string) => {
    const only = onlyDigits(raw);
    if (only.length > 1) {
      apply(only, Math.min(only.length, OTP_LENGTH) - 1);
      return;
    }
    const digit = only.slice(-1);
    const arr = slots();
    arr[index] = digit;
    apply(arr.join(''), digit ? index + 1 : index);
  };

  const onKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const arr = slots();
      if (arr[index]) {
        arr[index] = '';
        apply(arr.join(''), index);
      } else if (index > 0) {
        arr[index - 1] = '';
        apply(arr.join(''), index - 1);
      }
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusAt(index - 1);
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusAt(index + 1);
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = onlyDigits(e.clipboardData.getData('text')).slice(0, OTP_LENGTH);
    if (!pasted) return;
    apply(pasted, Math.min(pasted.length, OTP_LENGTH) - 1);
  };

  return (
    <div className="flex justify-center gap-2" dir="ltr" role="group" aria-label="کد ورود">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={1}
          value={digit}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          aria-label={`رقم ${i + 1}`}
          onChange={(e) => onBoxChange(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={onPaste}
          onFocus={(e) => e.target.select()}
          className={cn(
            'size-12 rounded-[10px] border border-line-strong bg-surface text-center text-lg font-semibold text-ink outline-none transition-colors focus:border-accent',
            disabled && 'opacity-60',
          )}
        />
      ))}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
