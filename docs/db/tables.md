# اسکیمای پایگاه‌دادهٔ پلتفرم کتاب‌صوتی نوا

این سند شرح کامل **۵۲ جدول** اسکیمای پلتفرم کتاب‌صوتی نوا است؛ از حساب کاربر و احراز هویت تا حقوق نشر، تقاضای جمعی، جهت‌گیری خلاقانه، کستینگ، تولید اپیزود، تجارت، مالی، تعامل شنونده، نظارت و رویدادهای دامنه. هر جدول از روی موجودیت‌های TypeORM توضیح داده شده و نقش آن در جریان محصول مشخص است.

---

## کاربران و احراز هویت

### `users`
حساب یکپارچهٔ کاربر در نوا؛ شنونده، گوینده و کارکنان روی یک هویت واحد هستند و قابلیت‌ها با نقش‌ها جدا می‌شوند، نه با حساب‌های جدا. وضعیت حساب، وضعیت گویندگی (برای مجوزدهی سریع) و وضعیت نظارت روی همین ردیف نگه‌داری می‌شود.

- `phone` — شمارهٔ یکتا (ایندکس unique)
- `displayName` — نام نمایشی
- `roles` — آرایهٔ نقش‌ها (پیش‌فرض `listener`)
- `status` — وضعیت حساب (`UserStatus`)
- `narratorStatus` — وضعیت گویندگی دنرمال‌شده از پروفایل
- `moderationStatus` — وضعیت نظارت
- `lastLoginAt` — آخرین ورود
- رابطهٔ `OneToOne` با `narrator_profiles`

### `user_preferences`
تنظیمات پخش شخصی هر کاربر؛ کلید اصلی همان `userId` است و ردیف جداگانه‌ای از نظر شناسهٔ تصادفی ندارد. این جدول رفتار پلیر را در دستگاه‌های مختلف هماهنگ می‌کند.

- `userId` — کلید اصلی (uuid)
- `autoplayNext` — پخش خودکار اپیزود بعدی
- `resumeAcrossDevices` — ادامه از همان نقطه در دستگاه‌های دیگر
- `downloadOnWifiOnly` — دانلود فقط روی وای‌فای
- `defaultSpeedPercent` — سرعت پخش ×۱۰۰ (مثلاً ۱۲۰ = ۱٫۲×)

### `narrator_profiles`
هویت گویندگی همان کاربر؛ وضعیت رسمی گوینده روی `users.narratorStatus` می‌ماند و این جدول مشخصات عمومی و تأیید هویت را نگه می‌دارد. با حذف کاربر، پروفایل با `CASCADE` حذف می‌شود.

- `userId` — کلید اصلی و FK به `users`
- `bio`, `headline`, `city` — معرفی عمومی
- `tags` — برچسب‌های صوتی/سبکی
- `voiceSampleAssetId` — نمونهٔ اصلی صدا
- `identityVerified` / `platformVerified` — تأیید هویت و نشان «گویندهٔ تأییدشدهٔ نوا»
- `samples` — نمونه‌های عمومی (assetId + title + durationSec)
- `submittedAt`, `activatedAt`, `reviewNote` — چرخهٔ بررسی پروفایل

### `otp_challenges`
چالش‌های یک‌بارمصرف برای ورود با شماره تلفن؛ رکوردها append-only هستند (`ImmutableEntity`). ایندکس روی `(phone, createdAt)` برای جستجوی چالش‌های اخیر استفاده می‌شود.

- `phone` — شمارهٔ هدف
- `codeHash` — هش کد OTP
- `expiresAt` — انقضا
- `attempts` — تعداد تلاش‌های ناموفق
- `consumedAt` — زمان مصرف موفق (nullable)

### `auth_sessions`
نشست‌های refresh-token قابل ابطال (خروج، تعلیق و مشابه). مانند OTP، بدون `updatedAt` و فقط با `createdAt` ذخیره می‌شود.

- `userId` — صاحب نشست
- `tokenHash` — هش توکن
- `expiresAt` — انقضای نشست
- `revokedAt` — ابطال صریح
- `userAgent` — عامل کاربر (اختیاری)

---

## کتاب و حقوق

### `books`
اثر ادبی در کاتالوگ؛ وجود کتاب به‌تنهایی به معنی امکان تولید نیست و وضعیت حقوق و دسترسی تعیین‌کننده است. متن جستجو از عنوان/نویسنده/مترجم نرمال‌سازی می‌شود.

- `title`, `originalTitle`, `author`, `translator`, `publisher`
- `firstPublishedYear`, `localPublishedYear` — سال میلادی و شمسی
- `description`, `coverUrl`, `coverTone`
- `isbn`, `externalIds`, `genres`, `language`
- `rightsStatus`, `rightsNote` — وضعیت و توضیح عمومی حقوق
- `availability`, `moderationStatus`
- `searchText` — فیلد جستجوی نرمال‌شده

### `rights_holders`
طرف‌هایی که می‌توانند حقوق اثر را داشته باشند و در سهم درآمد مشارکت کنند (ناشر، نویسنده، مترجم، وراث، آژانس).

- `name` — نام طرف
- `type` — `publisher` | `author` | `translator` | `estate` | `agency`
- `contact` — راه ارتباطی (اختیاری)

### `rights_agreements`
قرارداد یا تعیین حقوقی که کتاب را برای تولید صوت/فروش/دانلود باز می‌کند؛ انتزاع روی لایسنس، تشخیص مالکیت عمومی و اسناد مشابه. ارجاع سند حقوقی در آرشیو حقوقی است و عمومی نیست.

- `bookId`, `rightsHolderId`
- `type`, `status` — نوع و وضعیت توافق
- `startsAt`, `endsAt`
- `allowsAudioProduction`, `allowsSale`, `allowsDownload`
- `maxEditions` — سقف تعداد نسخه
- `documentRef`, `notes`, `createdById`

### `rights_status_changes`
ردپای حسابرسی تصمیم‌های تغییر وضعیت حقوق کتاب؛ رکوردها تغییرناپذیرند.

- `bookId`
- `fromStatus`, `toStatus` — انتقال `RightsStatus`
- `reason` — دلیل الزامی
- `actorId` — عامل تغییر (اختیاری)

---

## تقاضا و درخواست

### `book_requests`
تقاضای جمعی برای نسخهٔ بعدی یک کتاب؛ سفارش خرید نیست. شمارش حامیان کش است و منبع حقیقت جدول `request_supports` است. تیم تحریریه می‌تواند با `overrideReason` قبل از رسیدن به هدف، جهت‌گیری را آغاز کند.

- `bookId`, `status`
- `supporterCount` — شمارش کش‌شدهٔ حمایت‌های ACTIVE
- `demandTarget` — آستانهٔ هدف تقاضا
- `createdById`, `editionId` — پیوند به نسخه پس از شکل‌گیری
- `statusChangedAt`, `statusReason`, `overrideReason`
- ایندکس `(bookId, status)`

### `request_supports`
یک ردیف به ازای هر `(request, user)`؛ حمایت مجدد همان ردیف را دوباره ACTIVE می‌کند و ردیف تکراری ساخته نمی‌شود.

- یکتایی `Unique(['requestId', 'userId'])`
- `requestId`, `userId`
- `status` — `active` | `withdrawn`
- `withdrawnAt`

### `demand_milestones`
نقاط عطف تقاضا برای یک درخواست؛ هر آستانه در هر درخواست یکتاست. پرچم `isTarget` مشخص می‌کند کدام نقطه همان هدف اصلی است.

- یکتایی `Unique(['requestId', 'threshold'])`
- `requestId`, `threshold`, `isTarget`
- `ImmutableEntity` (فقط `createdAt`)

---

## جهت خلاقانه

### `creative_directions`
فرایند جهت‌گیری خلاقانهٔ جامعه برای نسخهٔ بعدی یک کتاب؛ معمولاً یک جهت به ازای هر درخواست (`requestId` یکتاست). ابعاد رأی‌گیری از قالب کپی می‌شوند و قابل سفارشی‌سازی‌اند؛ خروجی نهایی در `finalBrief` ذخیره می‌شود.

- `requestId` (unique), `bookId`
- `status` — چرخهٔ جمع‌آوری تا نهایی‌سازی
- `opensAt`, `closesAt`
- `dimensions` — ابعاد رأی‌گیری
- `voterCount` — تعداد کاربران متمایز رأی‌دهنده (کش)
- `finalBrief`, `finalizedAt`, `finalizedById`
- `publicNote` — توضیح عمومی مرحلهٔ بعد

### `direction_votes`
یک رأی به ازای هر کاربر در هر بُعد؛ تا وقتی رأی‌گیری باز است قابل تغییر است.

- یکتایی `Unique(['directionId', 'userId', 'dimensionKey'])`
- `directionId`, `userId`
- `dimensionKey`, `optionKey`

### `reference_samples`
نمونه‌های مرجع پلتفرم برای نشان دادن سبک‌های اجرا؛ می‌توانند به یک جهت وصل شوند یا عمومی باشند.

- `directionId` (nullable)
- `title`, `description`
- `assetId`, `durationSec`, `sortOrder`

---

## پیشنهادهای خلاقانه

### `creative_proposals`
تفسیر خلاقانه از کتاب در بستر یک جهت؛ به‌تنهایی تبدیل به `editions` نمی‌شود. پیشنهاد جامعه یا گوینده است و با رأی/نظر و وضعیت نظارت همراه می‌شود. پرچم `includedInBrief` نشان می‌دهد آیا تحریریه آن را در بریف نهایی لحاظ کرده است.

- `directionId`, `requestId`, `bookId`, `authorId`
- `kind` — نوع پیشنهاد (`ProposalKind`)
- `title`, `description`, `approach`, `optionChoices`, `tags`
- `sampleAssetId`
- `supportCount`, `opposeCount`, `commentCount`
- `includedInBrief`, `moderationStatus`

### `proposal_votes`
رأی حمایت/مخالفت کاربر برای یک پیشنهاد؛ هر کاربر فقط یک رأی روی هر پیشنهاد دارد.

- یکتایی `Unique(['proposalId', 'userId'])`
- `proposalId`, `userId`
- `value` — مقدار رأی (`ProposalVoteValue`)

---

## نسخه‌ها

### `editions`
یک تفسیر و تولید مشخص از یک کتاب؛ قیمت، حالت انتشار، بریف خلاقانه و کش‌های آماری روی همین موجودیت می‌نشینند. دو بعد وضعیت تولید (`status`) و انتشار (`publicationStatus`) جدا هستند.

- `bookId`, `requestId`, `directionId`
- `title`, `summary`, `tags`
- `status`, `publicationStatus`, `releaseMode`
- `creativeBrief`, `briefVoterCount`
- `priceAmount`, `currency`, `purchasable`, `downloadsEnabled`, `freePreviewEpisodes`
- `plannedEpisodeCount`, `estimatedDurationSec`, `releaseSchedule`, `productionDeadline`
- کش‌ها: `ratingAverage`, `ratingCount`, `listenerCount`
- `publishedAt`, `productionStartedAt`, `completedAt`

### `edition_narrators`
گویندگان منتخب یک نسخه؛ فقط همین افراد اجازهٔ تولید آن نسخه را دارند. می‌تواند به درخواست کستینگ (`applicationId`) پیوند بخورد.

- یکتایی `Unique(['editionId', 'userId'])`
- `editionId`, `userId`, `role`
- `status` — `EditionNarratorStatus`
- `applicationId`, `sortOrder`, `removedAt`

### `edition_status_changes`
ردپای تغییر وضعیت نسخه در دو بُعد production و publication؛ رکوردها تغییرناپذیرند.

- `editionId`
- `dimension` — `'production' | 'publication'`
- `fromStatus`, `toStatus`
- `reason`, `actorId`

---

## کستینگ

### `narrator_calls`
فراخوان تولید برای سقف محدود جایگاه گوینده روی یک نسخه. زمان باز/بسته شدن، متن تست صدا و تنظیمات امتیازدهی انتخاب اینجا تعریف می‌شود.

- `editionId`, `status`, `slots`
- `opensAt`, `closesAt`, `resultsExpectedAt`
- `maxSupportsPerUser`
- `auditionMinSec`, `auditionMaxSec`, `allowReapplyAfterWithdraw`
- `auditionText`, `auditionTextRef`
- `scoringConfig`, `finalizedAt`

### `narrator_applications`
درخواست شرکت گوینده در یک فراخوان؛ به پیشنهاد خلاقانهٔ گوینده و فایل تست صدا وصل است. بررسی فنی، حمایت جامعه و بازخورد تحریریه روی همین ردیف ثبت می‌شود.

- ایندکس `(callId, narratorId)`
- `callId`, `editionId`, `narratorId`, `proposalId`
- `auditionAssetId`, `auditionDurationSec`, `auditionMarkers`, `pitch`
- `status`, `technicalCheck`, `technicalNote`, `moderationStatus`
- `supportCount`, `commentCount`
- `availabilityNote`, `availabilityScore`, `editorialFeedback`

### `application_supports`
حمایت جامعه از یک درخواست کستینگ؛ هر کاربر روی هر درخواست فقط یک حمایت دارد و سقف حمایت در سطح فراخوان با `maxSupportsPerUser` کنترل می‌شود.

- یکتایی `Unique(['applicationId', 'userId'])`
- ایندکس `(callId, userId)`
- `applicationId`, `callId`, `userId`

### `editorial_evaluations`
ارزیابی تحریریه/پلتفرم از تست صدا؛ امتیاز ۰–۱۰ به ازای معیارها و یک نمرهٔ کلی. هر داور روی هر درخواست فقط یک ارزیابی دارد.

- یکتایی `Unique(['applicationId', 'reviewerId'])`
- `applicationId`, `reviewerId`
- `scores` — دیکشنری معیار→نمره
- `overall`, `notes`

### `selection_decisions`
نتیجهٔ فرایند انتخاب با رتبه‌بندی، پیکربندی امتیازدهی و گزینش‌های نهایی؛ برای حسابرسی قابل بازبینی است و می‌تواند از پیش‌نویس به نهایی برسد.

- `callId`, `status` — `draft` | `finalized`
- `ranking`, `scoringConfig`, `picks`
- `overrideReason`, `publicSummary`, `publicNote`
- `decidedById`, `finalizedAt`

---

## تولید

### `episodes`
اپیزود/فصل یک نسخه؛ شماره در هر نسخه یکتاست. اشاره‌گرهای `publishedRevisionId` و `activeRevisionId` نسخهٔ شنیده‌شده توسط شنونده و نسخهٔ در حال تولید را جدا می‌کنند.

- یکتایی `Unique(['editionId', 'number'])`
- `editionId`, `number`, `title`, `sourceLabel`
- `status`, `dueDate`, `scheduledPublishAt`
- `assignedNarratorIds` — خالی = هر گویندهٔ نسخه
- `publishedRevisionId`, `activeRevisionId`
- `durationSec`, `markers`, `publishedAt`, `listenerCount`

### `episode_revisions`
نسخه‌بندی صوت یک اپیزود؛ هر آپلود یک revision جدید است و تاریخچه نگه داشته می‌شود. دارایی‌های اصلی، مستر و استریم HQ/LQ و گزارش پردازش و تصمیم بازبینی اینجا ثبت می‌شوند.

- یکتایی `Unique(['episodeId', 'revisionNumber'])`
- `episodeId`, `revisionNumber`, `status`, `uploadedById`
- `originalAssetId`, `masterAssetId`, `streamHqAssetId`, `streamLqAssetId`
- `processingReport`, `narratorIds`, `revisionReason`
- `submittedAt`, `reviewedById`, `reviewedAt`, `reviewDecision`, `reviewFeedback`, `publishedAt`

### `episode_status_changes`
هر انتقال وضعیت اپیزود با عامل و یادداشت؛ برای حسابرسی تولید.

- `episodeId`
- `fromStatus`, `toStatus`
- `actorId`, `note`

### `production_messages`
پیام‌های بین گویندگان و ناظر کیفیت («پیام به ناظر»)؛ می‌تواند به کل نسخه یا یک اپیزود خاص مربوط باشد. رکوردها تغییرناپذیرند.

- `editionId`, `episodeId` (nullable)
- `authorId`, `body`

---

## رسانه

### `audio_assets`
فایل صوتی شناخته‌شده برای پلتفرم. فیلد `storageKey` داخلی است، با `select: false` از سریالایز کلاینت خارج می‌ماند و هرگز به کلاینت برنمی‌گردد.

- `kind`, `status`, `ownerId`
- `sourceAssetId` — دارایی مبدأ برای رندر مشتق
- `storageKey` (select: false), `originalFilename`, `contentType`
- `sizeBytes`, `durationSec`, `sampleRate`, `bitDepth`, `loudnessLufs`
- `moderationStatus`

### `upload_sessions`
آپلود تکه‌تکه و قابل ادامه؛ پس از قطع اتصال، کلاینت از `receivedBytes` ادامه می‌دهد. هدف آپلود (اپیزود، تست صدا، نمونه و غیره) و زمینهٔ اختیاری مشخص می‌شود.

- `ownerId`, `assetId`, `purpose`, `contextId`
- `filename`, `totalBytes`, `receivedBytes`
- `status` — `open` | `completed` | `aborted`
- `context`, `expiresAt`

### `processing_jobs`
کار پردازش ناهمگام پایدار که پس از ری‌استارت سرویس هم باقی می‌ماند؛ برای مستر اپیزود، تست صدا یا نمونه.

- `assetId`, `kind`, `subjectId`
- `status`, `attempts`, `error`
- `result` — findings و loudness برای حسابرسی/بازبین
- `startedAt`, `finishedAt`

---

## تجارت

### `purchases`
تراکنش مالی خرید یک نسخه؛ قیمت و شرایط درآمد در لحظهٔ ایجاد منجمد می‌شوند (`revenueTermsSnapshot`). وضعیت پرداخت و شناسه‌های درگاه برای تطبیق نگه داشته می‌شوند.

- ایندکس `(userId, editionId)`
- `userId`, `editionId`, `amount`, `currency`, `status`
- `revenueAgreementId`, `revenueTermsSnapshot`
- `gateway`, `gatewayAuthority`, `gatewayRefId`, `cardMask`, `fee`
- `paidAt`, `closedAt`, `expiresAt`, `refundReason`

### `payment_events`
تعاملات خام با درگاه برای تطبیق حساب؛ انواعی مثل initiated، callback، verified، refunded و reconciliation دستی را پوشش می‌دهد. تغییرناپذیر است.

- `purchaseId`, `type`
- `payload` — دادهٔ خام رویداد
- `actorId`

### `entitlements`
حق مصرف یک نسخه؛ جدا از نحوهٔ به‌دست‌آوردن (خرید، اعطای دستی و غیره). می‌تواند باطل شود بدون اینکه لزوماً تراکنش خرید حذف شود.

- ایندکس `(userId, editionId, status)`
- `userId`, `editionId`
- `source`, `sourceRef`
- `status`, `revokedAt`, `revokeReason`, `grantedById`

---

## مالی

### `revenue_agreements`
توافق نسخه‌بندی‌شدهٔ تسهیم درآمد یک edition؛ نسخه‌های قدیمی ویرایش نمی‌شوند و با supersede جایگزین می‌گردند. تولید ممکن است تا امضای گوینده (`signedAt`) شروع نشود.

- یکتایی `Unique(['editionId', 'version'])`
- `editionId`, `version`, `status`
- `terms` — شرایط تسهیم (`RevenueShareTerms`)
- `activatedAt`, `supersededAt`, `signedAt`
- `note`, `createdById`

### `ledger_entries`
دفترکل تغییرناپذیر؛ موجودی و گزارش درآمد فقط با جمع ردیف‌ها بازسازی می‌شود و فیلد mutable مثل totalRevenue وجود ندارد. ردیف‌های یک عملیات مالی (فروش، استرداد و …) با `groupId` مشترک گروه می‌شوند.

- ایندکس `(accountType, accountId)`
- `groupId`, `entryType`, `accountType`, `accountId`
- `amount` (IRR صحیح علامت‌دار), `currency`
- `editionId`, `purchaseId`, `payoutId`, `agreementId`
- `description`

### `payouts`
درخواست و پرداخت خروجی به یک حساب دفترکل (گوینده، صاحب حقوق و غیره).

- `accountType`, `accountId`
- `amount`, `status` — `requested` | `paid` | `cancelled`
- `bankReference`, `createdById`, `paidAt`

---

## تعامل شنونده

### `ratings`
امتیازدهی به edition (نه مستقیم به کتاب یا گوینده)؛ متن نقد اختیاری و معیارهای جزئی ممکن است. برای لیستینگ کتاب، `bookId` دنرمال شده است.

- یکتایی `Unique(['editionId', 'userId'])`
- `editionId`, `bookId`, `userId`
- `score`, `criteria`, `review`
- `moderationStatus`

### `comments`
نظر با زمینهٔ صریح؛ دقیقاً یکی از FKهای هدف پر است و `target` می‌گوید کدام. لایک‌ها فقط سیگنال اجتماعی‌اند و در انتخاب/رتبه‌بندی تست صدا یا پول استفاده نمی‌شوند.

- ایندکس `(target, createdAt)`
- `target` + یکی از: `bookId`, `editionId`, `narratorId`, `proposalId`, `applicationId`
- `parentId` — پاسخ به کامنت
- `authorId`, `body`
- `likeCount`, `replyCount`, `moderationStatus`

### `comment_likes`
لایک یک کاربر روی یک کامنت؛ تغییرناپذیر و یکتا به ازای جفت کامنت/کاربر.

- یکتایی `Unique(['commentId', 'userId'])`
- `commentId`, `userId`

### `listening_progress`
موقعیت ادامهٔ پخش به ازای اپیزود؛ برای همگام‌سازی بین دستگاه‌ها.

- یکتایی `Unique(['userId', 'episodeId'])`
- ایندکس `(userId, editionId)`
- `userId`, `editionId`, `episodeId`
- `positionSec`, `completed`

### `listening_days`
تجمیع روزانهٔ شنیدن؛ منبع آمار شنونده و واجد شرایط بودن برای امتیازدهی.

- یکتایی `Unique(['userId', 'episodeId', 'day'])`
- ایندکس `(editionId, day)`
- `userId`, `editionId`, `episodeId`
- `day` — YYYY-MM-DD (UTC)
- `seconds`

### `bookmarks`
نشانک موقعیت داخل اپیزود با یادداشت اختیاری.

- ایندکس `(userId, editionId)`
- `userId`, `editionId`, `episodeId`
- `positionSec`, `note`

### `library_items`
نسخه‌های ذخیره‌شده در کتابخانهٔ کاربر («Saved»).

- یکتایی `Unique(['userId', 'editionId'])`
- `userId`, `editionId`
- `ImmutableEntity`

### `follows`
دنبال‌کردن درخواست، نسخه یا گوینده برای دریافت اعلان؛ سیگنال اعتبار نیست.

- یکتایی `Unique(['userId', 'targetType', 'targetId'])`
- ایندکس `(targetType, targetId)`
- `userId`, `targetType`, `targetId`

---

## اعلان‌ها

### `notifications`
اعلان درون‌برنامه‌ای کاربر با دسته، متن و لینک ساخت‌یافته به موجودیت‌های دامنه. `dedupeKey` برای جلوگیری از تکرار و حسابرسی رویداد مولد استفاده می‌شود.

- ایندکس `(userId, createdAt)`
- `userId`, `category`, `title`, `body`
- `link` — `{ type, id, parentId? }`
- `dedupeKey`, `readAt`
- `ImmutableEntity`

### `notification_preferences`
ترجیح کانال اعلان به ازای هر دسته برای هر کاربر.

- یکتایی `Unique(['userId', 'category'])`
- `userId`, `category`
- `inApp` (پیش‌فرض true), `sms`, `email` (پیش‌فرض false)

---

## نظارت

### `moderation_actions`
تاریخچهٔ تغییرناپذیر هر تصمیم نظارتی روی اهداف مختلف (کاربر، کتاب، پیشنهاد و …).

- ایندکس `(target, targetId)`
- `target`, `targetId`
- `fromStatus`, `toStatus`
- `reason`, `actorId`

### `content_reports`
گزارش محتوای کاربر دربارهٔ یک هدف؛ هر گزارش‌دهنده روی هر هدف فقط یک گزارش دارد. وضعیت می‌تواند باز، حل‌شده یا ردشده باشد.

- یکتایی `Unique(['target', 'targetId', 'reporterId'])`
- `target`, `targetId`, `reporterId`
- `reason`, `status`
- `resolvedById`, `resolvedAt`

---

## اعتبار و رویدادها

### `reputation_snapshots`
اعتبار گوینده از فعالیت محاسبه می‌شود؛ اسنپ‌شات‌ها ورودی‌ها و نتیجه را برای حسابرسی نگه می‌دارند و تغییرناپذیرند.

- ایندکس `(narratorId, createdAt)`
- `narratorId`, `score`
- `signals` — سیگنال‌های ورودی
- `result` — نتیجهٔ محاسبه‌شده

### `domain_events`
لاگ append-only همهٔ رویدادهای دامنه؛ هم ردپای حسابرسی و هم منبع replay برای projectionها.

- ایندکس `(type, occurredAt)`
- `type`, `payload`
- `actorId`, `occurredAt`
