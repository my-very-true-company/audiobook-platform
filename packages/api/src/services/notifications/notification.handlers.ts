import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  DomainEvent,
  EditionNarratorStatus,
  EntitlementStatus,
  FollowTarget,
  NarratorProfileStatus,
  NotificationCategory as C,
} from '@nava/domain';
import { Follow, ListeningProgress } from '../engagement/entities/engagement.entities';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { Book } from '../books/entities/book.entity';
import { BookRequest } from '../requests/entities/request.entities';
import { Entitlement } from '../commerce/entities/commerce.entities';
import { NarratorApplication } from '../casting/entities/casting.entities';
import { NarratorProfile } from '../users/entities/narrator-profile.entity';
import { User } from '../users/entities/user.entity';
import { Episode } from '../production/entities/production.entities';
import { NotificationsService } from './notifications.service';

const fa = (n: number) => new Intl.NumberFormat('fa-IR').format(n);

/**
 * Turns domain events into notifications. The emitting use cases know
 * nothing about notifications — new channels or audiences are added here.
 */
@Injectable()
export class NotificationHandlers {
  constructor(
    private readonly notify: NotificationsService,
    @InjectRepository(Follow) private readonly follows: Repository<Follow>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(EditionNarrator) private readonly members: Repository<EditionNarrator>,
    @InjectRepository(Book) private readonly books: Repository<Book>,
    @InjectRepository(BookRequest) private readonly requests: Repository<BookRequest>,
    @InjectRepository(Entitlement) private readonly entitlements: Repository<Entitlement>,
    @InjectRepository(ListeningProgress) private readonly progress: Repository<ListeningProgress>,
    @InjectRepository(NarratorApplication)
    private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(NarratorProfile) private readonly profiles: Repository<NarratorProfile>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Episode) private readonly episodes: Repository<Episode>,
  ) {}

  private async followersOf(type: FollowTarget, id: string | null | undefined) {
    if (!id) return [];
    return (await this.follows.find({ where: { targetType: type, targetId: id } })).map(
      (f) => f.userId,
    );
  }

  /** Request followers + edition followers (people waiting for this edition). */
  private async editionAudience(editionId: string) {
    const e = await this.editions.findOneByOrFail({ id: editionId });
    return {
      edition: e,
      book: await this.books.findOneByOrFail({ id: e.bookId }),
      userIds: [
        ...(await this.followersOf(FollowTarget.BOOK_REQUEST, e.requestId)),
        ...(await this.followersOf(FollowTarget.EDITION, e.id)),
      ],
    };
  }

  private async narratorIds(editionId: string) {
    return (
      await this.members.find({ where: { editionId, status: EditionNarratorStatus.ACTIVE } })
    ).map((m) => m.userId);
  }

  @OnEvent('DemandMilestoneReached')
  async milestone(e: DomainEvent<'DemandMilestoneReached'>) {
    const book = await this.books.findOneByOrFail({ id: e.payload.bookId });
    const remaining = Math.max(0, e.payload.target - e.payload.milestone);
    await this.notify.notify({
      userIds: await this.followersOf(FollowTarget.BOOK_REQUEST, e.payload.requestId),
      category: C.REQUESTS,
      title: `درخواست «${book.title}» به ${fa(e.payload.milestone)} نفر رسید`,
      body:
        remaining > 0
          ? `فقط ${fa(remaining)} نفر دیگر تا بررسی برای تولید. دوستانتان را دعوت کنید.`
          : 'تقاضا به حد نصاب رسید؛ کتاب برای تولید بررسی می‌شود.',
      link: { type: 'request', id: e.payload.requestId, parentId: book.id },
      dedupeKey: `milestone:${e.payload.requestId}:${e.payload.milestone}`,
    });
  }

  @OnEvent('CreativeDirectionOpened')
  async directionOpened(e: DomainEvent<'CreativeDirectionOpened'>) {
    const book = await this.books.findOneByOrFail({ id: e.payload.bookId });
    await this.notify.notify({
      userIds: await this.followersOf(FollowTarget.BOOK_REQUEST, e.payload.requestId),
      category: C.DIRECTION,
      title: `تعیین شیوهٔ اجرای «${book.title}» آغاز شد`,
      body: 'دربارهٔ صدا، اجرا و فضاسازی نسخهٔ تازه رأی دهید.',
      link: { type: 'direction', id: e.payload.directionId, parentId: book.id },
    });
  }

  @OnEvent('CreativeDirectionFinalized')
  async directionFinalized(e: DomainEvent<'CreativeDirectionFinalized'>) {
    const book = await this.books.findOneByOrFail({ id: e.payload.bookId });
    const edition = e.payload.editionId
      ? await this.editions.findOneBy({ id: e.payload.editionId })
      : null;
    await this.notify.notify({
      userIds: await this.followersOf(FollowTarget.BOOK_REQUEST, e.payload.requestId),
      category: C.DIRECTION,
      title: `شرح خلاقانهٔ «${book.title}» نهایی شد`,
      body: edition?.creativeBrief?.summary ?? '',
      link: { type: 'book', id: book.id },
    });
  }

  @OnEvent('NarratorCallOpened')
  async callOpened(e: DomainEvent<'NarratorCallOpened'>) {
    const { edition, book, userIds } = await this.editionAudience(e.payload.editionId);
    await this.notify.notify({
      userIds,
      category: C.CASTING,
      title: `فراخوان گوینده برای «${book.title}» باز شد`,
      body: `${edition.title}، ${fa(e.payload.slots)} جایگاه گوینده.`,
      link: { type: 'call', id: e.payload.callId },
    });
    // narrators whose expertise matches the edition
    const narrators = await this.users.find({
      where: { narratorStatus: NarratorProfileStatus.ACTIVE },
      select: { id: true },
    });
    const profiles = narrators.length
      ? await this.profiles.find({ where: { userId: In(narrators.map((n) => n.id)) } })
      : [];
    const matching = profiles.filter((p) =>
      p.tags.some(
        (t) =>
          edition.tags.some((et) => et.includes(t) || t.includes(et)) || book.genres.includes(t),
      ),
    );
    await this.notify.notify({
      userIds: matching.map((p) => p.userId),
      category: C.CASTING,
      title: 'فراخوان تازه برای شما',
      body: `«${book.title}» — ${edition.title}؛ ${fa(e.payload.slots)} جایگاه`,
      link: { type: 'call', id: e.payload.callId },
      dedupeKey: `call-match:${e.payload.callId}`,
    });
  }

  @OnEvent('NarratorApplicationSubmitted')
  async applicationSubmitted(e: DomainEvent<'NarratorApplicationSubmitted'>) {
    const app = await this.applications.findOneByOrFail({ id: e.payload.applicationId });
    const { book, userIds } = await this.editionAudience(app.editionId);
    const narrator = await this.users.findOneByOrFail({ id: app.narratorId });
    await this.notify.notify({
      userIds,
      category: C.CASTING,
      title: `آزمون صدای تازه برای «${book.title}»`,
      body: `${narrator.displayName} پیشنهاد اجرای خود را ارسال کرد. گوش دهید و اگر پسندیدید حمایت کنید.`,
      link: { type: 'application', id: app.id },
      excludeUserId: app.narratorId,
    });
  }

  @OnEvent('NarratorSelected')
  async selected(e: DomainEvent<'NarratorSelected'>) {
    const { edition, book } = await this.editionAudience(e.payload.editionId);
    await this.notify.notify({
      userIds: [e.payload.narratorId],
      category: C.CASTING,
      title: `شما برای «${book.title} — ${edition.title}» انتخاب شدید`,
      body: `نقش شما: ${e.payload.role}. جزئیات قرارداد و برنامهٔ تولید در داشبورد گوینده است.`,
      link: { type: 'edition', id: edition.id },
    });
  }

  @OnEvent('NarratorNotSelected')
  async notSelected(e: DomainEvent<'NarratorNotSelected'>) {
    const app = await this.applications.findOneByOrFail({ id: e.payload.applicationId });
    const { edition, book } = await this.editionAudience(app.editionId);
    await this.notify.notify({
      userIds: [e.payload.narratorId],
      category: C.CASTING,
      title: `نتیجهٔ فراخوان «${book.title} — ${edition.title}»`,
      body: app.editorialFeedback
        ? `بازخورد تیم نوا: «${app.editorialFeedback}»`
        : 'این بار انتخاب نشدید؛ می‌توانید در فراخوان‌های بعدی شرکت کنید.',
      link: { type: 'application', id: app.id },
      dedupeKey: `not-selected:${app.id}`,
    });
  }

  @OnEvent('NarratorSelectionFinalized')
  async selectionFinalized(e: DomainEvent<'NarratorSelectionFinalized'>) {
    const { book, userIds } = await this.editionAudience(e.payload.editionId);
    const names = (await this.users.find({ where: { id: In(e.payload.narratorIds) } })).map(
      (u) => u.displayName,
    );
    await this.notify.notify({
      userIds,
      category: C.CASTING,
      title: `گویندگان «${book.title}» انتخاب شدند`,
      body: `${names.join(' و ')}، با ترکیب حمایت جامعه و ارزیابی تیم نوا.`,
      link: { type: 'call', id: e.payload.callId },
    });
  }

  @OnEvent('EpisodePublished')
  async episodePublished(e: DomainEvent<'EpisodePublished'>) {
    const { edition, book, userIds } = await this.editionAudience(e.payload.editionId);
    const owners = (
      await this.entitlements.find({
        where: { editionId: edition.id, status: EntitlementStatus.ACTIVE },
      })
    ).map((x) => x.userId);
    const listeners = (
      await this.progress.find({ where: { editionId: edition.id }, select: { userId: true } })
    ).map((x) => x.userId);
    const narratorNames = (
      await this.users.find({ where: { id: In(await this.narratorIds(edition.id)) } })
    ).map((u) => u.displayName);
    await this.notify.notify({
      userIds: [...userIds, ...owners, ...listeners],
      category: C.EPISODES,
      title: `فصل ${fa(e.payload.number)} «${book.title}» منتشر شد`,
      body: `${edition.title}، با صدای ${narratorNames.join(' و ')}.`,
      link: { type: 'edition', id: edition.id },
      dedupeKey: `episode:${e.payload.episodeId}`,
    });
  }

  @OnEvent('EditionPublished')
  async editionPublished(e: DomainEvent<'EditionPublished'>) {
    const { edition, book, userIds } = await this.editionAudience(e.payload.editionId);
    await this.notify.notify({
      userIds,
      category: C.EPISODES,
      title: `«${book.title} — ${edition.title}» منتشر شد`,
      body: 'اولین شنونده باشید.',
      link: { type: 'edition', id: edition.id },
    });
  }

  @OnEvent('EditionCompleted')
  async editionCompleted(e: DomainEvent<'EditionCompleted'>) {
    const { edition, book, userIds } = await this.editionAudience(e.payload.editionId);
    const listeners = (
      await this.progress.find({ where: { editionId: edition.id }, select: { userId: true } })
    ).map((x) => x.userId);
    const total = await this.episodes.count({ where: { editionId: edition.id } });
    await this.notify.notify({
      userIds: [...userIds, ...listeners],
      category: C.EPISODES,
      title: `تولید «${book.title}» کامل شد`,
      body: `هر ${fa(total)} فصل ${edition.title} در دسترس است. اولین نفری باشید که امتیاز می‌دهد.`,
      link: { type: 'edition', id: edition.id },
    });
  }

  @OnEvent('EpisodeRevisionRequested')
  async revisionRequested(e: DomainEvent<'EpisodeRevisionRequested'>) {
    const ep = await this.episodes.findOneByOrFail({ id: e.payload.episodeId });
    await this.notify.notify({
      userIds: await this.narratorIds(e.payload.editionId),
      category: C.PRODUCTION,
      title: `بازخورد ناظر برای فصل ${fa(ep.number)} — ${ep.title}`,
      body: e.payload.feedback,
      link: { type: 'episode', id: ep.id, parentId: ep.editionId },
    });
  }

  @OnEvent('EpisodeApproved')
  async approved(e: DomainEvent<'EpisodeApproved'>) {
    const ep = await this.episodes.findOneByOrFail({ id: e.payload.episodeId });
    await this.notify.notify({
      userIds: await this.narratorIds(e.payload.editionId),
      category: C.PRODUCTION,
      title: `فصل ${fa(ep.number)} تأیید شد`,
      body: ep.scheduledPublishAt
        ? 'در تاریخ برنامه‌ریزی‌شده منتشر می‌شود.'
        : 'به‌زودی منتشر می‌شود.',
      link: { type: 'episode', id: ep.id, parentId: ep.editionId },
    });
  }

  @OnEvent('AudioProcessingFailed')
  async processingFailed(e: DomainEvent<'AudioProcessingFailed'>) {
    if (!e.payload.revisionId) return;
    const ep = await this.episodes.findOneBy({ activeRevisionId: e.payload.revisionId });
    if (!ep) return;
    await this.notify.notify({
      userIds: await this.narratorIds(ep.editionId),
      category: C.PRODUCTION,
      title: `پردازش فصل ${fa(ep.number)} ناموفق بود`,
      body: e.payload.reason,
      link: { type: 'episode', id: ep.id, parentId: ep.editionId },
    });
  }

  @OnEvent('CommentPosted')
  async commentPosted(e: DomainEvent<'CommentPosted'>) {
    if (!e.payload.parentAuthorId) return;
    const author = await this.users.findOneByOrFail({ id: e.payload.authorId });
    await this.notify.notify({
      userIds: [e.payload.parentAuthorId],
      category: C.COMMENTS,
      title: `${author.displayName} به نظر شما پاسخ داد`,
      link: null,
      excludeUserId: e.payload.authorId,
    });
  }

  @OnEvent('PaymentCompleted')
  async paid(e: DomainEvent<'PaymentCompleted'>) {
    const { edition, book } = await this.editionAudience(e.payload.editionId);
    await this.notify.notify({
      userIds: [e.payload.userId],
      category: C.PURCHASES,
      title: 'خرید شما انجام شد',
      body: `${edition.title} «${book.title}»، ${fa(e.payload.amount / 10)} تومان.`,
      link: { type: 'purchase', id: e.payload.purchaseId },
    });
  }

  @OnEvent('PurchaseRefunded')
  async refunded(e: DomainEvent<'PurchaseRefunded'>) {
    const { book } = await this.editionAudience(e.payload.editionId);
    await this.notify.notify({
      userIds: [e.payload.userId],
      category: C.PURCHASES,
      title: `مبلغ خرید «${book.title}» بازگردانده شد`,
      link: { type: 'purchase', id: e.payload.purchaseId },
    });
  }

  @OnEvent('NarratorProfileActivated')
  async activated(e: DomainEvent<'NarratorProfileActivated'>) {
    await this.notify.notify({
      userIds: [e.payload.userId],
      category: C.CASTING,
      title: 'حالت گوینده برای شما فعال شد',
      body: 'اکنون می‌توانید در فراخوان‌ها شرکت کنید.',
      link: { type: 'narrator', id: e.payload.userId },
    });
  }
}
