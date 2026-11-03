'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Award, Megaphone, MicVocal, ShieldCheck, Users } from 'lucide-react';
import { get } from '@/lib/api';
import type { OpenCall } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { Cover } from '@/components/ui/Cover';
import { Button } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/Controls';
import { Seats } from '@/components/cards/Cards';
import { EmptyState, ListSkeleton } from '@/components/states/States';
import { num } from '@/utils/format';

const STEPS = [
  { icon: ShieldCheck, title: 'پروفایل حرفه‌ای', text: 'نمونهٔ صدا، تجربه و هویت خود را ثبت کنید تا در فراخوان‌ها شرکت کنید.' },
  { icon: Megaphone, title: 'شرکت در فراخوان', text: 'برای هر نسخه فقط چند جایگاه باز است؛ آزمون صدا و پیشنهاد خلاقانهٔ خود را بفرستید.' },
  { icon: Users, title: 'حمایت جامعه', text: 'شنوندگان از آزمون‌هایی که دوست دارند حمایت می‌کنند؛ این یکی از ورودی‌های انتخاب نهایی است.' },
  { icon: MicVocal, title: 'تولید در استودیو', text: 'پس از انتخاب، فصل‌ها را در استودیوی نوا آپلود می‌کنید و تیم کیفیت همراه شماست.' },
  { icon: Award, title: 'نسخهٔ رسمی', text: 'با انتشار فصل‌ها، امتیاز و درآمد شما از شنوندگان واقعی شکل می‌گیرد.' },
];

/** Landing for narrators — join casting and studio workflow */
export default function ForNarratorsPage() {
  const { user } = useAuth();
  const { data: calls, isLoading } = useQuery({
    queryKey: ['open-calls'],
    queryFn: () => get<OpenCall[]>('/calls'),
  });

  return (
    <div className="flex flex-col pb-20">
      <section className="bg-night text-night-text">
        <div className="page flex flex-col gap-8 py-16 lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-col gap-5">
            <span className="t-overline text-night-muted">برای گویندگان</span>
            <h1 className="text-[40px] leading-[1.35] font-extrabold">صدایتان را به کتاب‌هایی تبدیل کنید که جامعه درخواست کرده است</h1>
            <p className="max-w-xl t-body-l text-night-muted">
              در نوا هر نسخهٔ صوتی با تقاضای شنوندگان، شیوهٔ اجرای جامعه و فراخوان محدود گوینده ساخته می‌شود — نه با الگوریتم تصادفی.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              {user ? (
                <Button href="/account#narrator">تکمیل پروفایل گوینده</Button>
              ) : (
                <Button href="/login?next=/account%23narrator">ورود / ثبت‌نام</Button>
              )}
              <Button variant="secondary" href="/studio">
                ورود به استودیو
              </Button>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-3 rounded-[14px] bg-night-surface p-6 lg:w-[360px]">
            <span className="t-h4">چرا نوا؟</span>
            <ul className="flex flex-col gap-2 t-body text-night-muted">
              <li>· فراخوان‌های شفاف با مهلت و جایگاه مشخص</li>
              <li>· بازخورد فنی قبل از رقابت عمومی</li>
              <li>· قرارداد و سهم درآمد از شنوندگان</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="page flex flex-col gap-8 py-14">
        <SectionHeader title="مسیر گوینده در نوا" subtitle="از ثبت‌نام تا انتشار نسخهٔ رسمی" />
        <div className="grid gap-4 md:grid-cols-5">
          {STEPS.map((s) => (
            <div key={s.title} className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5">
              <span className="flex size-10 items-center justify-center rounded-full bg-accent-tint text-accent">
                <s.icon size={20} />
              </span>
              <span className="t-h4 text-ink">{s.title}</span>
              <p className="t-body text-ink-3">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-sunken py-14">
        <div className="page flex flex-col gap-6">
          <SectionHeader
            title="فراخوان‌های باز"
            subtitle="پروژه‌هایی که هم‌اکنون به آزمون صدا نیاز دارند"
            action={<Button variant="ghost" size="S" icon={ArrowLeft} href="/projects">همهٔ پروژه‌ها</Button>}
          />
          {isLoading ? (
            <ListSkeleton rows={2} />
          ) : calls?.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {calls.slice(0, 6).map((c) => (
                <div key={c.id} className="flex gap-4 rounded-[14px] border border-line bg-surface p-5">
                  {c.edition && <Cover title={c.edition.book.title} tone={c.edition.book.coverTone} size="S" />}
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <span className="t-h4 text-ink">{c.edition?.book.title}</span>
                    <span className="t-caption text-ink-3">{c.edition?.title}</span>
                    <Seats slots={c.slots} filled={0} />
                    <span className="t-caption text-ink-3">
                      {num(c.daysLeft)} روز مانده · {num(c.applicants)} شرکت‌کننده
                    </span>
                    <Button variant="ghost" size="S" icon={ArrowLeft} href={`/calls/${c.id}`} className="self-start">
                      جزئیات فراخوان
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={Megaphone} title="فعلاً فراخوان بازی نیست" text="به‌زودی پروژه‌های تازه اینجا اعلام می‌شوند." />
          )}
        </div>
      </section>
    </div>
  );
}
