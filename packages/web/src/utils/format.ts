import moment from 'moment-jalaali';

const fa = new Intl.NumberFormat('fa-IR');
const faDecimal = new Intl.NumberFormat('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 1842 → ۱٬۸۴۲ */
export const num = (n: number | null | undefined) => fa.format(n ?? 0);

/** 4.8 → ۴٫۸ */
export const dec = (n: number | null | undefined) => faDecimal.format(n ?? 0);

/** Persian digits inside any string ("فصل 4" → "فصل ۴"). */
export const faDigits = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

/** 12000 → ۱۲ هزار, 86000 → ۸۶ هزار, 950 → ۹۵۰ */
export const compact = (n: number) => {
  if (n >= 1_000_000) return `${dec(n / 1_000_000).replace('٫۰', '')} میلیون`;
  if (n >= 1000) return `${num(Math.round(n / 1000))} هزار`;
  return num(n);
};

/** Amounts are stored in rial; the product shows toman. */
export const toman = (rial: number) => `${num(Math.round(rial / 10))} تومان`;
export const millionToman = (rial: number) => dec(rial / 10 / 1_000_000);

/** 2530s → "۴۲:۱۰" / 3725 → "۱:۰۲:۰۵" */
export const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return faDigits(h ? `${h}:${mm}:${String(r).padStart(2, '0')}` : `${mm}:${String(r).padStart(2, '0')}`);
};

/** minutes as words: 2280s → "۳۸ دقیقه", 17520 → "۴ ساعت و ۵۲ دقیقه" */
export const duration = (sec: number) => {
  const m = Math.round(sec / 60);
  if (m < 60) return `${num(m)} دقیقه`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${num(h)} ساعت و ${num(r)} دقیقه` : `${num(h)} ساعت`;
};

export const shortMinutes = (sec: number) => `${num(Math.round(sec / 60))} د`;

/** Jalali date: "۲۰ آبان" or with year "۱۲ مهر ۱۴۰۵" */
export const jDate = (d: string | Date | null | undefined, withYear = false) =>
  d ? faDigits(moment(d).format(withYear ? 'jD jMMMM jYYYY' : 'jD jMMMM')) : '';

/** "دی ۱۴۰۵" */
export const jMonthYear = (d: string | Date | null | undefined) => (d ? faDigits(moment(d).format('jMMMM jYYYY')) : '');

export const jMonth = (d: string | Date) => moment(d).format('jMMMM');

moment.loadPersian({ dialect: 'persian-modern', usePersianDigits: false });

/** "۱۲ دقیقه پیش", "دیروز", "۳ روز پیش", "هفتهٔ پیش" */
export const ago = (d: string | Date) => {
  const diff = (Date.now() - new Date(d).getTime()) / 1000;
  if (diff < 60) return 'همین حالا';
  if (diff < 3600) return `${num(Math.floor(diff / 60))} دقیقه پیش`;
  if (diff < 86_400) return `${num(Math.floor(diff / 3600))} ساعت پیش`;
  const days = Math.floor(diff / 86_400);
  if (days === 1) return 'دیروز';
  if (days < 7) return `${num(days)} روز پیش`;
  if (days < 14) return 'هفتهٔ پیش';
  if (days < 30) return `${num(Math.floor(days / 7))} هفته پیش`;
  return jDate(d, true);
};

export const daysUntil = (d: string | Date) => Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000));

export const percent = (n: number) => `${num(Math.round(n))}٪`;

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
