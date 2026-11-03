import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { Providers } from '@/providers/Providers';

const vazirmatn = localFont({
  src: '../assets/fonts/Vazirmatn-Variable.woff2',
  variable: '--font-vazirmatn',
  weight: '100 900',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'نوا — کتاب صوتی، به انتخاب شنوندگان',
  description:
    'در نوا شنوندگان تعیین می‌کنند کدام کتاب صوتی شود و چطور روایت شود. گویندگان برای جایگاه‌های محدود هر نسخه رقابت می‌کنند.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" className={vazirmatn.variable}>
      <body className="min-h-screen bg-paper antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
