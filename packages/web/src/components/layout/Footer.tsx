import Link from 'next/link';
import { Logo } from './Logo';

const COLUMNS = [
  {
    title: 'نوا',
    links: [
      ['دربارهٔ ما', '/about'],
      ['چطور کار می‌کند', '/#how'],
      ['حقوق نشر و ناشران', '/about#rights'],
    ],
  },
  {
    title: 'برای گویندگان',
    links: [
      ['فراخوان‌های باز', '/projects'],
      ['راهنمای آزمون صدا', '/for-narrators'],
      ['قرارداد و درآمد', '/for-narrators#revenue'],
    ],
  },
  {
    title: 'پشتیبانی',
    links: [
      ['پرسش‌های رایج', '/about#faq'],
      ['تماس با ما', '/about#contact'],
      ['قوانین و حریم خصوصی', '/about#terms'],
    ],
  },
] as const;

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="page flex flex-col justify-between gap-16 pt-10 pb-12 md:flex-row">
        <div className="flex max-w-[360px] flex-col gap-3">
          <Logo className="py-4" />
          <p className="t-caption text-ink-3">
            پلتفرم کتاب صوتی جامعه‌محور؛ جایی که شنوندگان تقاضا را می‌سازند و گویندگان نسخه‌های رسمی
            را.
          </p>
        </div>
        <div className="flex gap-16">
          {COLUMNS.map((c) => (
            <div key={c.title} className="flex flex-col gap-2.5">
              <span className="t-body-strong text-ink">{c.title}</span>
              {c.links.map(([label, href]) => (
                <Link key={label} href={href} className="t-caption text-ink-3 hover:text-ink">
                  {label}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}
