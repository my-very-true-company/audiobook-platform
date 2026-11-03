'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { ImageKind } from '@nava/domain';
import { errorMessage, post } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Cover } from '@/components/ui/Cover';
import { Field, TextArea, TextInput } from '@/components/ui/Controls';
import { ImageUploadField } from '@/components/ui/ImageUpload';
import {
  AdminCard,
  AdminPageHeader,
  AdminSection,
  BackLink,
  RequirePerm,
} from '@/components/admin/ui';
import { cn } from '@/utils/format';

const COVER_TONES = [
  { key: 'crimson', label: 'زرشکی' },
  { key: 'slate', label: 'ذغالی' },
  { key: 'rose', label: 'صورتی' },
  { key: 'olive', label: 'زیتونی' },
  { key: 'sand', label: 'شنی' },
  { key: 'amber', label: 'کهربایی' },
  { key: 'ink', label: 'مرکبی' },
  { key: 'sky', label: 'آبی' },
  { key: 'fog', label: 'مه‌آلود' },
  { key: 'ash', label: 'خاکستری' },
  { key: 'earth', label: 'خاکی' },
  { key: 'jungle', label: 'طلایی' },
  { key: 'saffron', label: 'زعفرانی' },
  { key: 'night', label: 'شب' },
  { key: 'wine', label: 'شرابی' },
  { key: 'pearl', label: 'مرواریدی' },
] as const;

const SUGGESTED_GENRES = [
  'رمان',
  'داستان کوتاه',
  'ادبیات فارسی',
  'کلاسیک جهان',
  'کلاسیک روسی',
  'روان‌شناختی',
  'کودک و نوجوان',
  'پادآرمان‌شهری',
  'تاریخ',
  'شعر',
  'زندگی‌نامه',
  'فلسفه',
];

const LANGUAGES = [
  { value: 'fa', label: 'فارسی' },
  { value: 'en', label: 'انگلیسی' },
  { value: 'ar', label: 'عربی' },
  { value: 'fr', label: 'فرانسوی' },
  { value: 'de', label: 'آلمانی' },
  { value: 'ru', label: 'روسی' },
  { value: 'other', label: 'دیگر' },
];

interface CreatedBook {
  id: string;
  title: string;
}

function optionalTrim(value: string) {
  const t = value.trim();
  return t.length ? t : undefined;
}

function optionalInt(value: string) {
  const t = value.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isInteger(n) ? n : undefined;
}

export default function AdminNewBookPage() {
  const toast = useToast();
  const router = useRouter();

  const [title, setTitle] = useState('');
  const [originalTitle, setOriginalTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [translator, setTranslator] = useState('');
  const [publisher, setPublisher] = useState('');
  const [firstPublishedYear, setFirstPublishedYear] = useState('');
  const [localPublishedYear, setLocalPublishedYear] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverAssetId, setCoverAssetId] = useState<string | null>(null);
  const [coverTone, setCoverTone] = useState<string>('slate');
  const [isbn, setIsbn] = useState('');
  const [language, setLanguage] = useState('fa');
  const [genres, setGenres] = useState<string[]>([]);
  const [genreDraft, setGenreDraft] = useState('');
  const [goodreadsId, setGoodreadsId] = useState('');
  const [openLibraryId, setOpenLibraryId] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  const canSubmit = title.trim().length >= 1 && author.trim().length >= 1;

  const yearHint = useMemo(() => {
    const y = new Date().getFullYear();
    return `مثلاً ${y} (میلادی) یا ۱۴۰۰ (شمسی)`;
  }, []);

  const toggleGenre = (g: string) => {
    setGenres((prev) => {
      if (prev.includes(g)) return prev.filter((x) => x !== g);
      if (prev.length >= 10) {
        toast.error('حداکثر ۱۰ ژانر مجاز است');
        return prev;
      }
      return [...prev, g];
    });
  };

  const addCustomGenre = () => {
    const g = genreDraft.trim();
    if (!g) return;
    toggleGenre(g);
    setGenreDraft('');
  };

  const create = useMutation({
    mutationFn: () => {
      const externalIds: Record<string, string> = {};
      if (goodreadsId.trim()) externalIds.goodreads = goodreadsId.trim();
      if (openLibraryId.trim()) externalIds.openLibrary = openLibraryId.trim();

      return post<CreatedBook>('/admin/books', {
        title: title.trim(),
        author: author.trim(),
        originalTitle: optionalTrim(originalTitle),
        translator: optionalTrim(translator),
        publisher: optionalTrim(publisher),
        firstPublishedYear: optionalInt(firstPublishedYear),
        localPublishedYear: optionalInt(localPublishedYear),
        description: optionalTrim(description),
        coverUrl: optionalTrim(coverUrl),
        coverAssetId: coverAssetId ?? undefined,
        coverTone: coverTone || undefined,
        isbn: optionalTrim(isbn),
        language: language || 'fa',
        genres,
        externalIds: Object.keys(externalIds).length ? externalIds : undefined,
      });
    },
    onSuccess: (book) => {
      toast.success(`«${book.title}» به کاتالوگ اضافه شد`);
      router.push(`/admin/books/${book.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = () => {
    setFieldError(null);
    if (!title.trim()) {
      setFieldError('عنوان کتاب الزامی است');
      return;
    }
    if (!author.trim()) {
      setFieldError('نام نویسنده الزامی است');
      return;
    }
    if (firstPublishedYear.trim() && optionalInt(firstPublishedYear) === undefined) {
      setFieldError('سال انتشار میلادی باید عدد صحیح باشد');
      return;
    }
    if (localPublishedYear.trim() && optionalInt(localPublishedYear) === undefined) {
      setFieldError('سال انتشار شمسی باید عدد صحیح باشد');
      return;
    }
    create.mutate();
  };

  return (
    <RequirePerm permission="book.manage">
      <div className="flex flex-col gap-8">
        <div>
          <BackLink href="/admin/books" label="کتاب‌ها" />
          <AdminPageHeader
            title="افزودن کتاب جدید"
            description="اطلاعات اثر ادبی را وارد کنید. وضعیت حقوق پس از ایجاد به‌صورت «نامشخص» است و باید جداگانه بررسی شود."
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_240px]">
          <div className="flex flex-col gap-6">
            <AdminSection title="شناسهٔ اثر">
              <AdminCard className="grid gap-4 p-5 sm:grid-cols-2">
                <Field label="عنوان *" help="عنوان نمایشی در کاتالوگ و جستجو">
                  <TextInput
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="مثلاً جنایت و مکافات"
                    autoFocus
                    maxLength={200}
                  />
                </Field>
                <Field label="عنوان اصلی" help="اگر ترجمه است، عنوان زبان مبدأ">
                  <TextInput
                    value={originalTitle}
                    onChange={(e) => setOriginalTitle(e.target.value)}
                    placeholder="Crime and Punishment"
                    dir="auto"
                    maxLength={200}
                  />
                </Field>
                <Field label="نویسنده *">
                  <TextInput
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="فئودور داستایفسکی"
                    maxLength={160}
                  />
                </Field>
                <Field label="مترجم">
                  <TextInput
                    value={translator}
                    onChange={(e) => setTranslator(e.target.value)}
                    placeholder="مهری آهی"
                    maxLength={160}
                  />
                </Field>
                <Field label="ناشر">
                  <TextInput
                    value={publisher}
                    onChange={(e) => setPublisher(e.target.value)}
                    placeholder="نشر نیلوفر"
                    maxLength={160}
                  />
                </Field>
                <Field label="زبان">
                  <select
                    className="w-full rounded-[8px] border border-line-strong bg-surface px-3 t-body text-ink outline-none focus:border-accent"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="سال انتشار میلادی" help={yearHint}>
                  <TextInput
                    value={firstPublishedYear}
                    onChange={(e) => setFirstPublishedYear(e.target.value)}
                    inputMode="numeric"
                    dir="ltr"
                    className="text-left"
                    placeholder="1866"
                  />
                </Field>
                <Field label="سال انتشار شمسی">
                  <TextInput
                    value={localPublishedYear}
                    onChange={(e) => setLocalPublishedYear(e.target.value)}
                    inputMode="numeric"
                    dir="ltr"
                    className="text-left"
                    placeholder="1348"
                  />
                </Field>
                <Field label="شابک (ISBN)" className="sm:col-span-2">
                  <TextInput
                    value={isbn}
                    onChange={(e) => setIsbn(e.target.value)}
                    dir="ltr"
                    className="text-left"
                    placeholder="978-..."
                    maxLength={20}
                  />
                </Field>
              </AdminCard>
            </AdminSection>

            <AdminSection title="توضیحات">
              <AdminCard className="p-5">
                <Field label="خلاصه / معرفی" help="برای صفحهٔ کتاب و کشف نمایش داده می‌شود">
                  <TextArea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={6}
                    maxLength={5000}
                    placeholder="معرفی کوتاه اثر برای شنوندگان…"
                  />
                </Field>
              </AdminCard>
            </AdminSection>

            <AdminSection title="ژانر" description="حداکثر ۱۰ مورد. روی پیشنهادها کلیک کنید یا ژانر سفارشی اضافه کنید.">
              <AdminCard className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED_GENRES.map((g) => {
                    const on = genres.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleGenre(g)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 t-caption-strong transition-colors',
                          on ? 'bg-ink text-inverse' : 'border border-line bg-surface text-ink-2 hover:border-line-strong',
                        )}
                      >
                        {on && <Check size={12} />}
                        {g}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <TextInput
                    value={genreDraft}
                    onChange={(e) => setGenreDraft(e.target.value)}
                    placeholder="ژانر سفارشی"
                    className="flex-1"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomGenre();
                      }
                    }}
                  />
                  <Button size="S" variant="secondary" icon={Plus} onClick={addCustomGenre}>
                    افزودن
                  </Button>
                </div>
                {genres.length > 0 && (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    {genres.map((g) => (
                      <span
                        key={g}
                        className="inline-flex items-center gap-1 rounded-full bg-sunken px-3 py-1 t-caption text-ink"
                      >
                        {g}
                        <button type="button" aria-label={`حذف ${g}`} onClick={() => toggleGenre(g)}>
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </AdminCard>
            </AdminSection>

            <AdminSection title="جلد" description="آپلود تصویر جلد در object storage، یا پالت رنگی وقتی تصویری نیست.">
              <AdminCard className="flex flex-col gap-4 p-5">
                <ImageUploadField
                  kind={ImageKind.BOOK_COVER}
                  label="آپلود تصویر جلد"
                  onReady={(res) => {
                    setCoverAssetId(res.id);
                    setCoverUrl(res.url);
                    toast.success('جلد آپلود شد');
                  }}
                />
                {coverAssetId && (
                  <p className="t-caption text-ink-3">
                    تصویر در انبار ذخیره شد · پس از ایجاد کتاب به جلد متصل می‌شود
                  </p>
                )}
                <Field label="آدرس تصویر (اختیاری)" help="در صورت آپلود بالا پر می‌شود؛ یا URL خارجی">
                  <TextInput
                    value={coverUrl}
                    onChange={(e) => {
                      setCoverUrl(e.target.value);
                      if (!e.target.value.trim()) setCoverAssetId(null);
                    }}
                    dir="ltr"
                    className="text-left"
                    placeholder="https://..."
                    maxLength={500}
                  />
                </Field>
                <div>
                  <div className="mb-2 t-body-strong text-ink">پالت جلد پیش‌فرض</div>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {COVER_TONES.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        title={t.label}
                        onClick={() => setCoverTone(t.key)}
                        className={cn(
                          'rounded-[10px] border-2 p-1 transition-colors',
                          coverTone === t.key ? 'border-accent' : 'border-transparent hover:border-line',
                        )}
                      >
                        <Cover title={title || 'عنوان'} author={author || 'نویسنده'} tone={t.key} size="XS" />
                      </button>
                    ))}
                  </div>
                </div>
              </AdminCard>
            </AdminSection>

            <AdminSection title="شناسه‌های خارجی" description="اختیاری — برای تطبیق با منابع بیرونی.">
              <AdminCard className="grid gap-4 p-5 sm:grid-cols-2">
                <Field label="Goodreads ID">
                  <TextInput
                    value={goodreadsId}
                    onChange={(e) => setGoodreadsId(e.target.value)}
                    dir="ltr"
                    className="text-left"
                  />
                </Field>
                <Field label="Open Library ID">
                  <TextInput
                    value={openLibraryId}
                    onChange={(e) => setOpenLibraryId(e.target.value)}
                    dir="ltr"
                    className="text-left"
                  />
                </Field>
              </AdminCard>
            </AdminSection>

            {(fieldError || create.isError) && (
              <p className="t-caption text-unavailable">{fieldError || errorMessage(create.error)}</p>
            )}

            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
              <Button size="M" loading={create.isPending} disabled={!canSubmit} onClick={submit}>
                ایجاد کتاب
              </Button>
              <Button
                size="M"
                variant="ghost"
                disabled={create.isPending}
                onClick={() => router.push('/admin/books')}
              >
                انصراف
              </Button>
              <p className="t-caption text-ink-3">
                پس از ایجاد، وضعیت حقوق «نامشخص» است و تولید تا تأیید حقوق ممکن نیست.
              </p>
            </div>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <AdminCard className="flex flex-col items-center gap-4 p-5">
              <span className="t-caption-strong text-ink-3">پیش‌نمایش جلد</span>
              <Cover
                title={title || 'عنوان کتاب'}
                author={author || 'نویسنده'}
                tone={coverTone}
                src={coverUrl.trim() || null}
                size="M"
              />
              <div className="w-full text-center">
                <div className="t-body-strong text-ink line-clamp-2">{title || 'عنوان کتاب'}</div>
                <div className="t-caption text-ink-3">{author || 'نویسنده'}</div>
              </div>
            </AdminCard>
          </aside>
        </div>
      </div>
    </RequirePerm>
  );
}
