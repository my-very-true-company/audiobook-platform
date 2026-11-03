/** Notification categories, used for the inbox filters and per-category preferences. */
export enum NotificationCategory {
  REQUESTS = 'requests', // درخواست‌ها و تقاضا
  DIRECTION = 'direction', // شیوهٔ اجرا و رأی‌گیری
  CASTING = 'casting', // آزمون‌ها و انتخاب گوینده
  EPISODES = 'episodes', // انتشار فصل‌ها
  COMMENTS = 'comments', // نظرها و پاسخ‌ها
  PURCHASES = 'purchases', // خرید و پرداخت
  PRODUCTION = 'production', // narrator-side production workflow
}

export enum NotificationChannel {
  IN_APP = 'in_app',
  SMS = 'sms',
  EMAIL = 'email',
}

export enum FollowTarget {
  BOOK_REQUEST = 'book_request',
  EDITION = 'edition',
  NARRATOR = 'narrator',
}
