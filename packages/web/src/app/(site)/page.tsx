'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  Award,
  Compass,
  Headphones,
  HandHeart,
  Megaphone,
  Pause,
  Play,
  Search,
  Users,
  Vote,
} from 'lucide-react';
import { RightsStatus } from '@nava/domain';
import { get } from '@/lib/api';
import type { Grant, Home } from '@/types/api';
import { usePlayer } from '@/providers/PlayerProvider';
import { Button } from '@/components/ui/Button';
import { Cover } from '@/components/ui/Cover';
import { Avatar } from '@/components/ui/Avatar';
import { RightsBadge } from '@/components/ui/Badge';
import { SectionHeader } from '@/components/ui/Controls';
import { waveform } from '@/components/ui/Sample';
import { AuditionCard, BookCard, DemandCard, ProjectCard, Seats } from '@/components/cards/Cards';
import { HomeSkeleton } from '@/components/states/States';
import { useSupportApplication, useSupportBook } from '@/hooks/useActions';
import { compact, num, percent } from '@/utils/format';

const STEPS = [
  {
    n: '۰۱',
    title: 'درخواست',
    text: 'شنوندگان کتاب را درخواست می‌کنند و تقاضا جمع می‌شود.',
    icon: HandHeart,
  },
  {
    n: '۰۲',
    title: 'شیوهٔ اجرا',
    text: 'جامعه دربارهٔ صدا، لحن، سرعت و فضاسازی نظر می‌دهد.',
    icon: Vote,
  },
  {
    n: '۰۳',
    title: 'فراخوان گوینده',
    text: 'برای هر نسخه فقط چند جایگاه محدود باز می‌شود.',
    icon: Megaphone,
  },
  {
    n: '۰۴',
    title: 'انتخاب',
    text: 'حمایت جامعه و بازبینی کیفی نوا، با هم گوینده را انتخاب می‌کنند.',
    icon: Award,
  },
  {
    n: '۰۵',
    title: 'نسخهٔ رسمی',
    text: 'فصل‌ها منتشر می‌شوند و شنوندگان گوش می‌دهند و امتیاز می‌دهند.',
    icon: Headphones,
  },
];

export default function HomePage() {
  const { data, isLoading } = useQuery({ queryKey: ['home'], queryFn: () => get<Home>('/home') });
  const supportBook = useSupportBook();
  const supportApp = useSupportApplication();
  if (isLoading || !data) return <HomeSkeleton />;

  return (
    <>
      <Hero data={data} />

      {/* how it works */}
      <section id="how" className="bg-sunken py-14">
        <div className="page flex flex-col gap-7">
          <SectionHeader
            title="یک کتاب چطور در نوا صوتی می‌شود؟"
            subtitle="هر نسخهٔ صوتی، تفسیر مشخصی از یک کتاب است که جامعه شکلش داده و یک گوینده آن را ساخته است."
            action={<RightsBadge status={RightsStatus.LICENSED} />}
          />
          <div className="grid gap-4 md:grid-cols-5">
            {STEPS.map((s) => (
              <div
                key={s.n}
                className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-10 items-center justify-center rounded-full bg-accent-tint text-accent">
                    <s.icon size={18} />
                  </span>
                  <span className="t-numeral-s text-ink-4">{s.n}</span>
                </div>
                <span className="t-h4 text-ink">{s.title}</span>
                <p className="t-body text-ink-3">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* trending this week */}
      <section className="page flex flex-col gap-6 pt-14">
        <SectionHeader
          title="پرشنونده‌های این هفته"
          subtitle="نسخه‌های رسمی که این روزها بیشتر شنیده شده‌اند"
          action={
            <Button variant="ghost" size="S" icon={ArrowLeft} href="/search?tab=available">
              مشاهده همه
            </Button>
          }
        />
        <div className="flex gap-5 overflow-x-auto pb-2">
          {data.trending.map((e) => (
            <BookCard key={e.id} edition={e} />
          ))}
        </div>
      </section>

      {/* requested books */}
      <section className="page flex flex-col gap-6 pt-14">
        <SectionHeader
          title="خیلی‌ها منتظرشان هستند"
          subtitle="کتاب‌هایی با تقاضای بالا که هنوز نسخهٔ صوتی رسمی ندارند"
          action={
            <Button variant="ghost" size="S" icon={ArrowLeft} href="/search?tab=requested">
              همهٔ درخواست‌ها
            </Button>
          }
        />
        <div className="grid gap-6 md:grid-cols-3">
          {data.requests.map((r) => (
            <DemandCard
              key={r.id}
              request={r}
              onSupport={() => supportBook.support(r.bookId)}
              busy={supportBook.isPending}
            />
          ))}
        </div>
      </section>

      {/* active projects */}
      <section className="page flex flex-col gap-6 pt-14">
        <SectionHeader
          title="پروژه‌های فعال"
          subtitle="نسخه‌هایی که الان در مرحلهٔ رقابت، انتخاب یا تولید هستند"
          action={
            <Button variant="ghost" size="S" icon={ArrowLeft} href="/projects">
              همهٔ پروژه‌ها
            </Button>
          }
        />
        <div className="grid gap-6 md:grid-cols-3">
          {data.projects.map((p) => (
            <ProjectCard key={p.id} edition={p} />
          ))}
        </div>
      </section>

      {/* latest auditions */}
      <section className="page flex flex-col gap-6 pt-14">
        <SectionHeader
          title="تازه‌ترین آزمون‌های صدا"
          subtitle="به نمونه‌ها گوش دهید و از تفسیری که می‌پسندید حمایت کنید"
          action={
            <Button variant="ghost" size="S" icon={ArrowLeft} href="/projects">
              همهٔ آزمون‌ها
            </Button>
          }
        />
        <div className="grid items-start gap-6 md:grid-cols-3">
          {data.auditions.map((a) => (
            <div key={a.id} className="flex flex-col gap-3">
              <Link
                href={`/calls/${a.call.id}`}
                className="flex items-center gap-2 t-caption-strong text-ink-2"
              >
                <span className="h-5 w-3.5 rounded-sm bg-accent" />
                <span className="text-ink-3">برای</span> {a.edition.title}
              </Link>
              <AuditionCard
                application={a}
                onSupport={() =>
                  supportApp.toggle(a.id, a.viewerSupported, a.narrator?.displayName)
                }
                busy={supportApp.isPending}
              />
            </div>
          ))}
        </div>
      </section>

      <RequestBand />
    </>
  );
}

function Hero({ data }: { data: Home }) {
  const live = data.liveProject;
  return (
    <section className="page flex flex-col-reverse items-center justify-between gap-16 pt-16 pb-[72px] lg:flex-row">
      <div className="flex flex-1 flex-col items-start gap-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-tint px-2.5 py-1 t-caption-strong text-accent">
          <AudioLines size={14} />
          کتاب صوتی، به انتخاب شنوندگان
        </span>
        <h1 className="text-[40px] leading-[1.35] font-black text-ink md:text-[52px]">
          کتاب بعدی را
          <br />
          با صدای خودت انتخاب کن.
        </h1>
        <p className="max-w-[560px] t-body-l text-ink-2">
          در نوا شنوندگان تعیین می‌کنند کدام کتاب صوتی شود و چطور روایت شود. گویندگان برای
          جایگاه‌های محدود هر نسخه رقابت می‌کنند و بهترین تفسیر، با بازبینی کیفی نوا، به نسخهٔ رسمی
          تبدیل می‌شود.
        </p>
        <div className="flex items-center gap-3">
          <Button icon={HandHeart} href="/request">
            درخواست کتاب
          </Button>
          <Button variant="secondary" icon={Compass} href="/search">
            کشف کتاب‌های صوتی
          </Button>
        </div>
        <div className="flex items-center gap-10 pt-4">
          <Stat value={num(data.stats.publishedEditions)} label="نسخهٔ رسمی منتشرشده" />
          <Stat value={num(data.stats.projectsInProduction)} label="پروژهٔ در حال تولید" />
          <Stat value={compact(data.stats.activeListeners)} label="شنوندهٔ فعال" />
        </div>
      </div>
      {live && <LiveProject live={live} />}
    </section>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="t-numeral-s text-ink">{value}</span>
      <span className="t-caption text-ink-3">{label}</span>
    </div>
  );
}

function LiveProject({ live }: { live: NonNullable<Home['liveProject']> }) {
  const player = usePlayer();
  const e = live.call.edition;
  const a = live.topAudition;
  const key = a ? `sample:${a.id}` : '';
  const playing = a && player.isCurrent(key) && player.playing;
  const bars = waveform(a?.id ?? 'x', 28);
  const progress =
    a && player.isCurrent(key) && player.duration ? player.position / player.duration : 0;

  return (
    <Link
      href={`/calls/${live.call.id}`}
      className="flex w-full max-w-[520px] flex-col gap-5 rounded-3xl bg-night p-7 text-night-text"
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 t-caption-strong">
          <span className="size-2 animate-pulse rounded-full bg-night-accent" />
          پروژهٔ زنده
        </span>
        <span className="t-caption text-night-muted">به‌روزرسانی: همین حالا</span>
      </div>
      <div className="flex gap-5">
        <Cover title={e.book.title} author={e.book.author} tone={e.book.coverTone} src={e.book.coverUrl} size="M" />
        <div className="flex flex-1 flex-col items-start gap-2.5">
          <span className="t-h3">{e.book.title}</span>
          <span className="t-caption text-night-muted">
            {[e.book.author, e.book.translator && `ترجمهٔ ${e.book.translator}`]
              .filter(Boolean)
              .join('، ')}
          </span>
          <span className="flex items-center gap-2 rounded-[10px] bg-night-surface px-2.5 py-1.5 t-caption-strong">
            <Users size={16} className="text-night-accent" />
            {num(live.demand)} نفر این کتاب را خواسته‌اند
          </span>
          <span className="flex items-center gap-2 t-caption text-night-muted">
            <Seats slots={live.call.slots} filled={live.call.slotsFilled} size={12} />
            {num(live.call.slots)} جایگاه گوینده، {num(live.applicants)} متقاضی
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-[14px] bg-night-surface p-4">
        <span className="t-overline text-night-muted">ترجیح جامعه برای این نسخه</span>
        {live.topPreferences.map((p) => (
          <div key={p.dimension} className="flex items-center gap-3">
            <span className="w-24 shrink-0 t-caption">{p.option}</span>
            <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-night-raised">
              <span
                className="h-full rounded-full bg-night-accent"
                style={{ width: `${p.percent}%` }}
              />
            </span>
            <span className="t-caption-strong">{percent(p.percent)}</span>
          </div>
        ))}
      </div>
      {a && (
        <div className="flex items-center gap-3 rounded-[14px] border border-night-raised px-3.5 py-3">
          <Avatar initials={a.narrator?.initials ?? ''} seed={a.narrator?.id} size={40} />
          <span className="flex flex-col">
            <span className="t-caption-strong">آزمون صدای {a.narrator?.displayName}</span>
            <span className="t-caption text-night-muted">
              {(a.proposal?.tags ?? []).slice(0, 2).join('، ')}
            </span>
          </span>
          <span
            className="flex h-[22px] flex-1 items-center justify-end gap-0.5 overflow-hidden"
            aria-hidden
          >
            {bars.map((h, i) => (
              <span
                key={i}
                className={
                  i / bars.length < Math.max(progress, 0.45)
                    ? 'w-[3px] rounded-full bg-night-accent'
                    : 'w-[3px] rounded-full bg-night-raised'
                }
                style={{ height: h - 2 }}
              />
            ))}
          </span>
          <button
            type="button"
            aria-label={playing ? 'توقف' : 'پخش آزمون'}
            onClick={(ev) => {
              ev.preventDefault();
              if (player.isCurrent(key)) player.toggle();
              else
                void player.play({
                  key,
                  kind: 'sample',
                  title: `آزمون صدای ${a.narrator?.displayName}`,
                  subtitle: e.book.title,
                  grant: () => get<Grant>(`/playback/applications/${a.id}`),
                });
            }}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-night-text text-night"
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
        </div>
      )}
    </Link>
  );
}

function RequestBand() {
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <section className="page pt-[72px] pb-14">
      <div className="flex flex-col items-center justify-between gap-12 rounded-3xl bg-night px-8 py-12 md:flex-row md:px-14">
        <div className="flex flex-1 flex-col gap-3">
          <h2 className="t-h1 text-night-text">کتابی که دوست دارید هنوز صوتی نشده؟</h2>
          <p className="t-body-l text-night-muted">
            درخواستش را ثبت کنید. هر درخواست به یک تقاضای جمعی اضافه می‌شود؛ وقتی تقاضا به حد نصاب
            برسد و حقوق انتشار تأیید شود، فراخوان گوینده باز می‌شود.
          </p>
        </div>
        <form
          className="flex w-full max-w-[440px] flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/request${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
          }}
        >
          <label className="flex items-center gap-2.5 rounded-[10px] border border-night-raised bg-night-surface px-4 py-3.5">
            <Search size={18} className="text-night-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="نام کتاب یا نویسنده را بنویسید…"
              className="w-full bg-transparent t-body text-night-text outline-none placeholder:text-night-muted"
            />
          </label>
          <div className="flex items-center gap-3">
            <Button icon={HandHeart} type="submit">
              درخواست کتاب
            </Button>
            <span className="t-caption text-night-muted">رایگان است و فقط یک کلیک.</span>
          </div>
        </form>
      </div>
    </section>
  );
}
