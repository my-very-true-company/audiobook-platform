/** Persian labels for admin panel enums / statuses. */

export const ROLE_LABEL: Record<string, string> = {
  admin: 'مدیر',
  editor: 'سردبیر',
  reviewer: 'ناظر کیفی',
  finance: 'مالی',
  rights_manager: 'حقوق نشر',
  moderator: 'ناظر محتوا',
  listener: 'شنونده',
};

export const USER_STATUS_LABEL: Record<string, string> = {
  active: 'فعال',
  suspended: 'تعلیق',
  banned: 'مسدود',
};

export const NARRATOR_STATUS_LABEL: Record<string, string> = {
  inactive: 'غیرفعال',
  pending_verification: 'در انتظار تأیید',
  active: 'فعال',
  suspended: 'تعلیق',
};

export const RIGHTS_STATUS_LABEL: Record<string, string> = {
  unknown: 'نامشخص',
  pending_review: 'در بررسی',
  eligible: 'واجد شرایط',
  licensed: 'دارای مجوز',
  public_domain: 'مالکیت عمومی',
  restricted: 'محدود',
  unavailable: 'غیرقابل‌دسترس',
};

export const REQUEST_STATUS_LABEL: Record<string, string> = {
  open: 'باز',
  gathering_demand: 'جمع‌آوری تقاضا',
  direction_active: 'جهت‌دهی فعال',
  narrator_selection: 'انتخاب گوینده',
  in_production: 'در تولید',
  fulfilled: 'تحقق‌یافته',
  unavailable: 'غیرقابل‌دسترس',
  closed: 'بسته',
};

export const DIRECTION_STATUS_LABEL: Record<string, string> = {
  collecting: 'جمع‌آوری',
  active: 'فعال',
  finalized: 'نهایی‌شده',
  cancelled: 'لغو',
};

export const EDITION_STATUS_LABEL: Record<string, string> = {
  draft: 'پیش‌نویس',
  selection: 'انتخاب گوینده',
  ready_for_production: 'آمادهٔ تولید',
  in_production: 'در تولید',
  under_review: 'بازبینی',
  completed: 'تکمیل',
  cancelled: 'لغو',
  archived: 'بایگانی',
};

export const PUBLICATION_STATUS_LABEL: Record<string, string> = {
  unpublished: 'منتشرنشده',
  published: 'منتشرشده',
  suspended: 'تعلیق انتشار',
  withdrawn: 'جمع‌آوری‌شده',
};

export const CALL_STATUS_LABEL: Record<string, string> = {
  scheduled: 'زمان‌بندی‌شده',
  open: 'باز',
  evaluating: 'در ارزیابی',
  finalized: 'نهایی',
  cancelled: 'لغو',
};

export const APPLICATION_STATUS_LABEL: Record<string, string> = {
  submitted: 'ثبت‌شده',
  under_review: 'در بررسی',
  shortlisted: 'لیست کوتاه',
  selected: 'انتخاب‌شده',
  rejected: 'ردشده',
  withdrawn: 'انصراف',
};

export const TECHNICAL_CHECK_LABEL: Record<string, string> = {
  pending: 'در انتظار',
  passed: 'قبول',
  failed: 'رد فنی',
};

export const EPISODE_STATUS_LABEL: Record<string, string> = {
  not_started: 'شروع‌نشده',
  uploaded: 'آپلودشده',
  processing: 'پردازش',
  processing_failed: 'خطای پردازش',
  processed: 'پردازش‌شده',
  ready_for_review: 'آمادهٔ بازبینی',
  revision_required: 'نیاز به اصلاح',
  approved: 'تأییدشده',
  published: 'منتشرشده',
  rejected: 'ردشده',
};

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: 'در انتظار',
  paid: 'پرداخت‌شده',
  failed: 'ناموفق',
  refunded: 'استرداد',
  cancelled: 'لغو',
};

export const JOB_STATUS_LABEL: Record<string, string> = {
  queued: 'صف',
  running: 'در حال اجرا',
  succeeded: 'موفق',
  failed: 'ناموفق',
};

export const MODERATION_STATUS_LABEL: Record<string, string> = {
  visible: 'نمایان',
  hidden: 'پنهان',
  under_review: 'در بررسی',
  rejected: 'رد',
  removed: 'حذف',
};

export const MODERATED_TARGET_LABEL: Record<string, string> = {
  book: 'کتاب',
  creative_proposal: 'پیشنهاد',
  narrator_application: 'درخواست گویندگی',
  comment: 'نظر',
  episode: 'فصل',
  audio_asset: 'فایل صوتی',
  user: 'کاربر',
  rating: 'امتیاز',
};

export const PAYOUT_STATUS_LABEL: Record<string, string> = {
  requested: 'درخواست‌شده',
  paid: 'پرداخت‌شده',
  cancelled: 'لغو',
};

export const LEDGER_ENTRY_TYPE_LABEL: Record<string, string> = {
  sale_share: 'سهم فروش',
  payment_fee: 'کارمزد درگاه',
  refund_reversal: 'برگشت استرداد',
  payout: 'تسویه',
  adjustment: 'تعدیل',
};

export const LEDGER_ACCOUNT_TYPE_LABEL: Record<string, string> = {
  platform: 'پلتفرم',
  narrator: 'گوینده',
  rights_holder: 'حقوق‌دار',
  payment_provider: 'درگاه پرداخت',
};

export const LEDGER_GROUP_KIND_LABEL: Record<string, string> = {
  sale: 'فروش',
  refund: 'استرداد',
  payout: 'تسویه',
  adjustment: 'تعدیل',
  other: 'سند',
};

export const labelOf = (map: Record<string, string>, value: string | null | undefined, fallback?: string) =>
  (value && map[value]) || fallback || value || '—';
