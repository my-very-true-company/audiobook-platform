'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Bell,
  Check,
  CircleAlert,
  CircleCheck,
  Headphones,
  HandHeart,
  Link2,
  Megaphone,
  Search,
  Share2,
  ShieldCheck,
  Users,
  Vote,
} from 'lucide-react';
import { DEFAULT_DIMENSIONS } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import type { BookPage, RequestCard, SearchResult } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Cover } from '@/components/ui/Cover';
import { Badge, RightsBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Rating, TextArea } from '@/components/ui/Controls';
import { Lifecycle, Progress } from '@/components/ui/Progress';
import { Tag } from '@/components/cards/EditionRow';
import { EmptyState, ListSkeleton } from '@/components/states/States';
import { cn, faDigits, num } from '@/utils/format';

const AFTER = [
  { icon: Users, title: 'جمع شدن تقاضا', text: 'وقتی تعداد کافی نفر بخواهند، کتاب بررسی می‌شود.' },
  { icon: ShieldCheck, title: 'بررسی حقوق انتشار', text: 'نوا با ناشر و صاحب اثر توافق می‌کند.' },
  { icon: Vote, title: 'تعیین شیوهٔ اجرا', text: 'جامعه دربارهٔ صدا و فضای اجرا نظر می‌دهد.' },
  {
    icon: Megaphone,
    title: 'فراخوان گوینده',
    text: 'گویندگان برای چند جایگاه محدود رقابت می‌کنند.',
  },
  {
    icon: Headphones,
    title: 'انتشار نسخهٔ رسمی',
    text: 'به شما خبر می‌دهیم تا اولین شنونده باشید.',
  },
];

function RequestView() {
  const params = useSearchParams();
  const bookId = params.get('book');
  const { data, isLoading } = useQuery({
    queryKey: ['book', bookId],
    queryFn: () => get<BookPage>(`/books/${bookId}`),
    enabled: !!bookId,
  });
  const [done, setDone] = useState<RequestCard | null>(null);

  if (!bookId) return <PickBook initial={params.get('title') ?? ''} />;
  if (isLoading || !data)
    return (
      <div className="page py-10">
        <ListSkeleton rows={3} />
      </div>
    );
  if (done) return <Done data={data} request={done} />;
  if (!data.rights.canRequest) return <Unavailable data={data} />;
  return <RequestForm data={data} onDone={setDone} />;
}

function Header({ step }: { step: 1 | 2 | 3 }) {
  const steps = ['انتخاب کتاب', 'پیوستن به تقاضا', 'شیوهٔ اجرا (اختیاری)'];
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="t-h1 text-ink">درخواست کتاب</h1>
        <p className="t-body text-ink-3">
          درخواست شما سفارش اختصاصی نیست؛ به یک تقاضای جمعی اضافه می‌شود.
        </p>
      </div>
      <ol className="flex items-center gap-3">
        {steps.map((s, i) => {
          const n = i + 1;
          return (
            <li key={s} className="flex items-center gap-3">
              {i > 0 && <span className="h-px w-8 bg-line-strong" />}
              <span
                className={cn(
                  'flex size-6 items-center justify-center rounded-full t-caption-strong',
                  n < step
                    ? 'bg-ink text-inverse'
                    : n === step
                      ? 'bg-accent text-inverse'
                      : 'border border-line-strong text-ink-3',
                )}
              >
                {n < step ? <Check size={14} /> : num(n)}
              </span>
              <span className={cn('t-caption-strong', n === step ? 'text-ink' : 'text-ink-3')}>
                {s}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function AfterSidebar() {
  return (
    <aside className="flex w-full shrink-0 flex-col gap-5 lg:w-[340px]">
      <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
        <span className="t-h4 text-ink">بعد از درخواست چه می‌شود؟</span>
        {AFTER.map((s) => (
          <div key={s.title} className="flex items-start gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2">
              <s.icon size={16} />
            </span>
            <span className="flex flex-col">
              <span className="t-body-strong text-ink">{s.title}</span>
              <span className="t-caption text-ink-3">{s.text}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-start gap-2 rounded-[14px] bg-selection-soft p-4">
        <CircleAlert size={16} className="mt-0.5 shrink-0 text-selection" />
        <span className="flex flex-col gap-1">
          <span className="t-body-strong text-selection">
            هر کتاب درخواستی لزوماً تولید نمی‌شود
          </span>
          <span className="t-caption text-ink-2">
            تولید به تأیید حقوق انتشار بستگی دارد. اگر توافق ممکن نشود، شفاف اطلاع می‌دهیم.
          </span>
        </span>
      </div>
    </aside>
  );
}

function PickBook({ initial }: { initial: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [term, setTerm] = useState(initial);
  const { data, isFetching } = useQuery({
    queryKey: ['request-pick', term],
    queryFn: () => get<SearchResult>('/search', { q: term, tab: 'books' }),
    enabled: term.trim().length > 1,
  });
  return (
    <div className="page flex flex-col gap-8 py-10">
      <Header step={1} />
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
          <span className="t-h4 text-ink">۱. کدام کتاب را می‌خواهید؟</span>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setTerm(q);
            }}
            className="flex items-center gap-3 rounded-xl border border-line-strong px-4 py-3"
          >
            <Search size={18} className="text-ink-3" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="نام کتاب یا نویسنده"
              className="flex-1 bg-transparent t-body outline-none"
              autoFocus
            />
            <Button type="submit" size="S" loading={isFetching}>
              جستجو
            </Button>
          </form>
          {data &&
            (data.books.length ? (
              <div className="flex flex-col">
                {data.books.map((b) => (
                  <button
                    key={b.book.id}
                    type="button"
                    onClick={() =>
                      router.push(
                        b.editionCounts.published
                          ? `/books/${b.book.id}`
                          : `/request?book=${b.book.id}`,
                      )
                    }
                    className="flex items-center gap-4 border-b border-line py-3 text-start last:border-b-0 hover:bg-paper"
                  >
                    <Cover
                      title={b.book.title}
                      author={b.book.author}
                      tone={b.book.coverTone}
                      size="XS"
                    />
                    <span className="flex flex-1 flex-col">
                      <span className="t-body-strong text-ink">{b.book.title}</span>
                      <span className="t-caption text-ink-3">{b.book.author}</span>
                    </span>
                    {b.editionCounts.published ? (
                      <Badge
                        status="published"
                        label={`${num(b.editionCounts.published)} نسخهٔ صوتی دارد`}
                      />
                    ) : b.request ? (
                      <span className="t-caption-strong text-ink-2">
                        {num(b.request.demand.supporters)} درخواست
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Search}
                title="این کتاب در فهرست نوا نیست"
                text="فهرست آثار قابل‌درخواست را تیم حقوق نشر به‌روز می‌کند. لطفاً با نام دیگری جستجو کنید یا بعداً سر بزنید."
              />
            ))}
        </div>
        <AfterSidebar />
      </div>
    </div>
  );
}

function BookBox({ data }: { data: BookPage }) {
  return (
    <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-6">
      <div className="flex items-center justify-between">
        <span className="t-h4 text-ink">۱. کتاب انتخاب‌شده</span>
        <Link href="/request" className="t-caption-strong text-accent">
          تغییر کتاب
        </Link>
      </div>
      <div className="flex items-center gap-4">
        <Cover
          title={data.book.title}
          author={data.book.author}
          tone={data.book.coverTone}
          size="XS"
        />
        <div className="flex flex-1 flex-col gap-1">
          <span className="t-h3 text-ink">{data.book.title}</span>
          <span className="t-caption text-ink-3">
            {[
              data.book.author,
              data.book.publisher && `نشر ${data.book.publisher}`,
              data.book.localPublishedYear && faDigits(data.book.localPublishedYear),
            ]
              .filter(Boolean)
              .join('، ')}
          </span>
          <span className="flex flex-wrap gap-1.5">
            {data.book.genres.map((g) => (
              <Tag key={g}>{g}</Tag>
            ))}
          </span>
        </div>
        <RightsBadge status={data.rights.status} />
      </div>
    </div>
  );
}

function RequestForm({ data, onDone }: { data: BookPage; onDone: (r: RequestCard) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin } = useAuth();
  const [prefs, setPrefs] = useState<Record<string, string>>({});
  const [proposal, setProposal] = useState('');
  const r = data.request;
  const supporters = r?.demand.supporters ?? 0;
  const target = r?.demand.target ?? 0;

  const submit = useMutation({
    mutationFn: (withPrefs: boolean) =>
      post<RequestCard>(`/books/${data.book.id}/request`, {
        preferences: withPrefs
          ? Object.entries(prefs).map(([dimensionKey, optionKey]) => ({ dimensionKey, optionKey }))
          : undefined,
        proposal: withPrefs && proposal.trim().length >= 20 ? proposal.trim() : undefined,
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries();
      onDone(res);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const send = (withPrefs: boolean) => {
    if (!requireLogin()) return;
    if (withPrefs && proposal.trim() && proposal.trim().length < 20)
      return toast.error('پیشنهاد باید دست‌کم ۲۰ نویسه باشد');
    submit.mutate(withPrefs);
  };

  if (r?.viewerSupports)
    return (
      <div className="page flex flex-col gap-8 py-10">
        <Header step={2} />
        <EmptyState
          icon={CircleCheck}
          title="شما پیش‌تر این کتاب را درخواست داده‌اید"
          text={`اکنون ${num(supporters)} نفر منتظر «${data.book.title}» هستند.`}
          action={{ label: 'مشاهدهٔ کتاب', href: `/books/${data.book.id}` }}
        />
      </div>
    );

  return (
    <div className="page flex flex-col gap-8 py-10">
      <Header step={2} />
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <BookBox data={data} />

          <div className="flex flex-col gap-5 rounded-[14px] border-[1.5px] border-accent bg-surface p-6">
            <div className="flex items-center justify-between">
              <span className="t-h4 text-ink">۲. پیوستن به تقاضا</span>
              <Badge status="demand" />
            </div>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="flex flex-col">
                <span className="text-[40px] leading-tight font-extrabold text-ink">
                  {num(supporters)} نفر
                </span>
                <span className="t-caption text-ink-3">پیش از شما این کتاب را خواسته‌اند</span>
              </div>
              {target > 0 && (
                <div className="flex w-full max-w-[380px] flex-col gap-1.5">
                  <div className="flex items-center justify-between t-caption">
                    <span className="t-caption-strong text-ink">تا بررسی برای تولید</span>
                    <span className="text-ink-3">
                      {num(supporters)} از {num(target)}
                    </span>
                  </div>
                  <Progress value={supporters / target} />
                  <span className="t-caption text-ink-3">
                    وقتی تقاضا به {num(target)} نفر برسد، کتاب برای تولید بررسی می‌شود؛ با تأیید
                    حقوق، انتشار نهایی می‌شود.
                  </span>
                </div>
              )}
            </div>
            <div className="flex items-start gap-3 rounded-[10px] bg-accent-tint p-4">
              <span className="flex size-5 shrink-0 items-center justify-center rounded bg-accent text-inverse">
                <Check size={14} strokeWidth={3} />
              </span>
              <span className="flex flex-col gap-1">
                <span className="t-body-strong text-ink">من هم این کتاب را می‌خواهم.</span>
                <span className="t-caption text-ink-2">
                  با درخواست این کتاب، به جمع شنوندگانی می‌پیوندید که می‌خواهند این اثر به یک کتاب
                  صوتی رسمی تبدیل شود. درخواست رایگان است و هر زمان بخواهید می‌توانید آن را پس
                  بگیرید.
                </span>
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-5 rounded-[14px] border border-line bg-surface p-6">
            <div className="flex items-start justify-between gap-3">
              <span className="flex flex-col gap-1">
                <span className="t-h4 text-ink">۳. دوست دارید چطور روایت شود؟</span>
                <span className="t-caption text-ink-3">
                  اختیاری است. نظر شما با نظر بقیه جمع می‌شود و «ترجیح جامعه» را می‌سازد؛ هیچ نظر
                  تکی، مشخصات نهایی نیست.
                </span>
              </span>
              <span className="rounded-full bg-sunken px-2.5 py-1 t-caption-strong text-ink-3">
                اختیاری
              </span>
            </div>
            {DEFAULT_DIMENSIONS.map((d) => (
              <div key={d.key} className="flex flex-col gap-2.5">
                <span className="t-body-strong text-ink">{d.label}</span>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={d.label}>
                  {d.options.map((o) => {
                    const on = prefs[d.key] === o.key;
                    return (
                      <button
                        key={o.key}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() =>
                          setPrefs((p) =>
                            on
                              ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== d.key))
                              : { ...p, [d.key]: o.key },
                          )
                        }
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-4 py-2 t-label',
                          on
                            ? 'bg-ink text-inverse'
                            : 'border border-line bg-surface text-ink-2 hover:border-line-strong',
                        )}
                      >
                        {on && <Check size={14} />}
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <label className="flex flex-col gap-2">
              <span className="t-body-strong text-ink">پیشنهاد خودتان (اختیاری)</span>
              <TextArea
                value={proposal}
                onChange={(e) => setProposal(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="مثلاً: «صدای راوی زنی میان‌سال باشد با لهجهٔ ملایم شیرازی؛ موسیقی فقط در آغاز فصل‌ها.»"
              />
              <span className="t-caption text-ink-3">
                پیشنهادهای برای دیگران نمایش داده می‌شود و می‌توانند از آن حمایت کنند.
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="ghost" onClick={() => send(false)} disabled={submit.isPending}>
              فقط درخواست، بدون نظر دربارهٔ اجرا
            </Button>
            <Button icon={HandHeart} loading={submit.isPending} onClick={() => send(true)}>
              ثبت درخواست
            </Button>
          </div>
        </div>
        <AfterSidebar />
      </div>
    </div>
  );
}

function Done({ data, request }: { data: BookPage; request: RequestCard }) {
  const toast = useToast();
  const follow = useMutation({
    mutationFn: () => post('/follows', { targetType: 'book_request', targetId: request.id }),
    onSuccess: () => toast.success('هر تغییر در مسیر این کتاب را خبر می‌دهیم'),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const share = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/books/${data.book.id}`);
      toast.success('پیوند کپی شد');
    } catch {
      toast.error('کپی پیوند ممکن نشد');
    }
  };
  return (
    <div className="page flex flex-col items-center gap-6 py-14 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-published-soft text-published">
        <CircleCheck size={30} />
      </span>
      <h1 className="t-h1 text-ink">به جمع {num(request.demand.supporters)} نفر پیوستید</h1>
      <p className="t-body text-ink-3">
        درخواست شما برای «{data.book.title}» ثبت شد. هر مرحله از مسیر این کتاب را به شما خبر
        می‌دهیم.
      </p>
      <div className="flex w-full max-w-[720px] flex-col gap-5 rounded-[14px] border border-line bg-surface p-6 text-start">
        <div className="flex items-center gap-4">
          <Cover
            title={data.book.title}
            author={data.book.author}
            tone={data.book.coverTone}
            size="XS"
          />
          <div className="flex flex-1 flex-col gap-1.5">
            <span className="t-h4 text-ink">{data.book.title}</span>
            <div className="flex items-center justify-between t-caption">
              <span className="t-caption-strong text-ink">
                {num(request.demand.supporters)} از {num(request.demand.target)} نفر
              </span>
              <span className="text-ink-3">
                {request.demand.targetReached
                  ? 'حد نصاب رسید'
                  : `${num(request.demand.remaining)} نفر تا بررسی برای تولید`}
              </span>
            </div>
            <Progress value={request.demand.ratio} />
          </div>
          <Badge status="demand" />
        </div>
        <Lifecycle step={1} />
        <span className="h-px w-full bg-line" />
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-start gap-2">
            <Share2 size={16} className="mt-1 text-accent" />
            <span className="flex flex-col">
              <span className="t-body-strong text-ink">دوستانتان را دعوت کنید</span>
              <span className="t-caption text-ink-3">
                هر درخواست تازه، این کتاب را یک قدم به نسخهٔ صوتی رسمی نزدیک‌تر می‌کند.
              </span>
            </span>
          </span>
          <Button variant="secondary" size="S" icon={Link2} onClick={() => void share()}>
            کپی پیوند
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {data.direction?.votingOpen && (
          <Button icon={Vote} href={`/directions/${data.direction.id}`}>
            مشارکت در تعیین شیوهٔ اجرا
          </Button>
        )}
        <Button
          variant="secondary"
          icon={Bell}
          loading={follow.isPending}
          onClick={() => follow.mutate()}
        >
          دنبال‌کردن وضعیت
        </Button>
        <Button variant="ghost" href="/">
          بازگشت به کشف
        </Button>
      </div>
    </div>
  );
}

function Unavailable({ data }: { data: BookPage }) {
  const toast = useToast();
  const { requireLogin } = useAuth();
  const { data: similar } = useQuery({
    queryKey: ['similar', data.book.genres[0]],
    queryFn: () => get<SearchResult>('/search', { genre: data.book.genres[0], tab: 'available' }),
  });
  const notify = useMutation({
    mutationFn: () => post('/follows', { targetType: 'book_request', targetId: data.request!.id }),
    onSuccess: () => toast.success('اگر شرایط تغییر کند، اولین نفری هستید که باخبر می‌شود'),
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="page flex flex-col items-center gap-10 py-14">
      <div className="flex w-full max-w-[720px] flex-col gap-5 rounded-[18px] border border-line bg-surface p-8">
        <div className="flex items-start gap-5">
          <span className="flex h-[132px] w-[88px] shrink-0 items-center justify-center rounded-[3px] bg-sunken text-ink-4">
            <Ban size={28} />
          </span>
          <div className="flex flex-col gap-2">
            <Badge status="unavailable" className="self-start" />
            <h1 className="t-h2 text-ink">این کتاب در حال حاضر امکان تولید ندارد</h1>
            <span className="t-body text-ink-3">
              «{data.book.title}»، {data.book.author}
            </span>
            <RightsBadge status={data.rights.status} />
          </div>
        </div>
        <p className="t-body text-ink-2">
          {data.book.rightsNote ??
            'حقوق انتشار صوتی این اثر به‌صورت انحصاری در اختیار ناشر دیگری است و فعلاً امکان توافق وجود ندارد.'}{' '}
          درخواست‌ها را نگه می‌داریم؛ اگر شرایط تغییر کند، اولین نفری هستید که باخبر می‌شود.
        </p>
        {data.request && (
          <div className="flex items-center gap-2 rounded-[10px] bg-paper p-3 t-caption text-ink-2">
            <Users size={14} />
            {num(data.request.demand.supporters)} نفر این کتاب را خواسته‌اند؛ این عدد در گفتگو با
            صاحبان حقوق به کار می‌آید.
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {data.request && (
            <Button
              icon={Bell}
              loading={notify.isPending}
              onClick={() => requireLogin() && notify.mutate()}
            >
              وقتی ممکن شد خبرم کن
            </Button>
          )}
          <Button variant="ghost" href="/request">
            کتاب دیگری را درخواست کنید
          </Button>
        </div>
      </div>
      {similar && similar.books.length > 0 && (
        <section className="flex w-full max-w-[720px] flex-col gap-4">
          <span className="t-overline text-ink-3">کتاب‌های مشابهی که می‌توانید صوتی بشنوید</span>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {similar.books.slice(0, 4).map((b) => (
              <Link key={b.book.id} href={`/books/${b.book.id}`} className="flex flex-col gap-2">
                <Cover
                  title={b.book.title}
                  author={b.book.author}
                  tone={b.book.coverTone}
                  size="M"
                />
                <span className="t-body-strong text-ink">{b.book.title}</span>
                <span className="t-caption text-ink-3">{b.book.author}</span>
                <span className="flex items-center gap-2 t-caption text-ink-3">
                  {b.bestRating && <Rating value={b.bestRating.average} />}
                  {num(b.editionCounts.published)} نسخهٔ صوتی
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function RequestPage() {
  return (
    <Suspense>
      <RequestView />
    </Suspense>
  );
}
