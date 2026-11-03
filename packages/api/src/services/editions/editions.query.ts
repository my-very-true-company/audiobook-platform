import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  EditionNarratorStatus,
  EditionStatus,
  EntitlementStatus,
  EpisodeStatus,
  FollowTarget,
  ModerationStatus,
  NarratorCallStatus,
  PublicationStatus,
  daysLeft,
  editionJourneyStage,
  isPubliclyAvailable,
  productionProgress,
} from '@nava/domain';
import { must } from 'src/shared/utils/text';
import { Edition, EditionNarrator } from './entities/edition.entities';
import { Book } from '../books/entities/book.entity';
import { Episode } from '../production/entities/production.entities';
import { NarratorCall } from '../casting/entities/casting.entities';
import { Entitlement } from '../commerce/entities/commerce.entities';
import { Follow, LibraryItem, ListeningProgress } from '../engagement/entities/engagement.entities';
import { UsersDirectory } from '../users/users-directory.service';

export const bookCard = (b: Book) => ({
  id: b.id,
  title: b.title,
  author: b.author,
  translator: b.translator,
  coverUrl: b.coverUrl,
  coverTone: b.coverTone,
  genres: b.genres,
  rightsStatus: b.rightsStatus,
});

/** Read models for editions: cards, the edition page, episode lists. */
@Injectable()
export class EditionsQuery {
  constructor(
    private readonly directory: UsersDirectory,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(EditionNarrator) private readonly narrators: Repository<EditionNarrator>,
    @InjectRepository(Book) private readonly books: Repository<Book>,
    @InjectRepository(Episode) private readonly episodes: Repository<Episode>,
    @InjectRepository(NarratorCall) private readonly calls: Repository<NarratorCall>,
    @InjectRepository(Entitlement) private readonly entitlements: Repository<Entitlement>,
    @InjectRepository(LibraryItem) private readonly library: Repository<LibraryItem>,
    @InjectRepository(Follow) private readonly follows: Repository<Follow>,
    @InjectRepository(ListeningProgress) private readonly progress: Repository<ListeningProgress>,
  ) {}

  /** Visible to the public: anything past draft that isn't cancelled/withdrawn/hidden. */
  isPublicEdition(e: Edition) {
    return (
      e.moderationStatus === ModerationStatus.VISIBLE &&
      e.status !== EditionStatus.CANCELLED &&
      e.status !== EditionStatus.ARCHIVED &&
      e.publicationStatus !== PublicationStatus.WITHDRAWN
    );
  }

  async cards(editions: Edition[], viewerId: string | null = null) {
    if (!editions.length) return [];
    const ids = editions.map((e) => e.id);
    const [narrators, books, episodes, calls, entitled, saved] = await Promise.all([
      this.narrators.find({ where: { editionId: In(ids), status: EditionNarratorStatus.ACTIVE }, order: { sortOrder: 'ASC' } }),
      this.books.find({ where: { id: In([...new Set(editions.map((e) => e.bookId))]) } }),
      this.episodes.find({
        where: { editionId: In(ids) },
        select: { id: true, editionId: true, status: true, publishedRevisionId: true, dueDate: true, durationSec: true, number: true },
      }),
      this.calls.find({ where: { editionId: In(ids) }, order: { createdAt: 'DESC' } }),
      viewerId
        ? this.entitlements.find({ where: { userId: viewerId, editionId: In(ids), status: EntitlementStatus.ACTIVE } })
        : Promise.resolve([] as Entitlement[]),
      viewerId ? this.library.find({ where: { userId: viewerId, editionId: In(ids) } }) : Promise.resolve([] as LibraryItem[]),
    ]);
    const users = await this.directory.map(narrators.map((n) => n.userId));

    return editions.map((e) => {
      const book = books.find((b) => b.id === e.bookId)!;
      const eps = episodes.filter((x) => x.editionId === e.id);
      const call = calls.find((c) => c.editionId === e.id) ?? null;
      const progress = productionProgress(eps);
      return {
        id: e.id,
        bookId: e.bookId,
        title: e.title,
        summary: e.summary,
        tags: e.tags,
        status: e.status,
        publicationStatus: e.publicationStatus,
        stage: editionJourneyStage({
          status: e.status,
          publicationStatus: e.publicationStatus,
          callStatus: call?.status ?? null,
          rightsStatus: book.rightsStatus,
        }),
        isOfficial: e.publicationStatus === PublicationStatus.PUBLISHED,
        available: isPubliclyAvailable(e),
        book: bookCard(book),
        narrators: narrators
          .filter((n) => n.editionId === e.id)
          .map((n) => ({ ...users.get(n.userId)!, role: n.role })),
        rating: { average: e.ratingAverage, count: e.ratingCount },
        listenerCount: e.listenerCount,
        progress: {
          ...progress,
          planned: Math.max(e.plannedEpisodeCount, progress.total),
          publishedDurationSec: eps.filter((x) => x.status === EpisodeStatus.PUBLISHED).reduce((a, x) => a + x.durationSec, 0),
        },
        call: call
          ? {
              id: call.id,
              status: call.status,
              slots: call.slots,
              closesAt: call.closesAt,
              resultsExpectedAt: call.resultsExpectedAt,
              daysLeft: call.status === NarratorCallStatus.OPEN ? daysLeft(call) : 0,
            }
          : null,
        price: { amount: e.priceAmount, currency: e.currency, purchasable: e.purchasable, freePreviewEpisodes: e.freePreviewEpisodes },
        productionDeadline: e.productionDeadline,
        releaseSchedule: e.releaseSchedule,
        publishedAt: e.publishedAt,
        completedAt: e.completedAt,
        viewer: viewerId
          ? {
              entitled: entitled.some((x) => x.editionId === e.id),
              saved: saved.some((x) => x.editionId === e.id),
            }
          : null,
      };
    });
  }

  async card(id: string, viewerId: string | null = null) {
    const e = await must(this.editions.findOne({ where: { id } }), 'edition');
    return (await this.cards([e], viewerId))[0];
  }

  async byBook(bookId: string, viewerId: string | null) {
    const rows = await this.editions.find({ where: { bookId }, order: { createdAt: 'ASC' } });
    return this.cards(rows.filter((e) => this.isPublicEdition(e) && e.status !== EditionStatus.DRAFT), viewerId);
  }

  /** Public episode list: published episodes are playable; others only show their stage. */
  async episodeList(editionId: string, viewerId: string | null) {
    const e = await must(this.editions.findOne({ where: { id: editionId } }), 'edition');
    const eps = await this.episodes.find({ where: { editionId }, order: { number: 'ASC' } });
    const progress = viewerId
      ? await this.progress.find({ where: { userId: viewerId, editionId } })
      : [];
    return eps
      .filter((x) => x.moderationStatus === ModerationStatus.VISIBLE)
      .map((x) => {
        const p = progress.find((pp) => pp.episodeId === x.id);
        const listenable = x.publishedRevisionId !== null;
        return {
          id: x.id,
          number: x.number,
          title: x.title,
          durationSec: x.durationSec,
          listenable,
          free: e.priceAmount === 0 || x.number <= e.freePreviewEpisodes,
          /** public stage, not the internal workflow state */
          publicStage: listenable
            ? 'published'
            : [EpisodeStatus.READY_FOR_REVIEW, EpisodeStatus.APPROVED, EpisodeStatus.PROCESSED, EpisodeStatus.PROCESSING, EpisodeStatus.UPLOADED, EpisodeStatus.REVISION_REQUIRED].includes(x.status)
              ? 'processing'
              : x.dueDate && x.dueDate.getTime() - Date.now() < 10 * 86_400_000
                ? 'recording'
                : 'upcoming',
          scheduledPublishAt: x.scheduledPublishAt,
          publishedAt: x.publishedAt,
          markers: listenable ? x.markers : [],
          viewerProgress: p ? { positionSec: p.positionSec, completed: p.completed } : null,
        };
      });
  }

  /** Full edition page. */
  async page(editionId: string, viewerId: string | null) {
    const e = await must(this.editions.findOne({ where: { id: editionId } }), 'edition');
    const [card] = await this.cards([e], viewerId);
    const book = await this.books.findOneByOrFail({ id: e.bookId });
    const siblings = await this.byBook(e.bookId, viewerId);
    const episodes = await this.episodeList(e.id, viewerId);
    let resume: { episodeId: string; number: number; positionSec: number } | null = null;
    let following = false;
    if (viewerId) {
      const last = await this.progress.findOne({ where: { userId: viewerId, editionId }, order: { updatedAt: 'DESC' } });
      if (last) {
        const ep = episodes.find((x) => x.id === last.episodeId);
        if (ep) resume = { episodeId: ep.id, number: ep.number, positionSec: last.positionSec };
      }
      following = await this.follows.exist({ where: { userId: viewerId, targetType: FollowTarget.EDITION, targetId: editionId } });
    }
    return {
      ...card,
      book: { ...bookCard(book), description: book.description, firstPublishedYear: book.firstPublishedYear },
      creativeBrief: e.creativeBrief,
      briefVoterCount: e.briefVoterCount,
      ratingDistribution: e.ratingDistribution,
      downloadsEnabled: e.downloadsEnabled,
      episodes,
      otherEditions: siblings.filter((s) => s.id !== e.id),
      viewer: card.viewer ? { ...card.viewer, resume, following } : null,
    };
  }
}
