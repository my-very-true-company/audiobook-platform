import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Not, Repository } from 'typeorm';
import {
  ACTIVE_REQUEST_STATUSES,
  ApplicationStatus,
  BookAvailability,
  BookRequestStatus,
  COMPETING_STATUSES,
  EditionStatus,
  ModerationStatus,
  NarratorCallStatus,
  PublicationStatus,
  TechnicalCheck,
  rightsAllow,
} from '@nava/domain';
import { must, normalizeSearch } from 'src/shared/utils/text';
import { Book } from '../books/entities/book.entity';
import { Edition } from '../editions/entities/edition.entities';
import { BookRequest } from '../requests/entities/request.entities';
import { NarratorApplication, NarratorCall } from '../casting/entities/casting.entities';
import { ListeningDay } from '../engagement/entities/engagement.entities';
import { User } from '../users/entities/user.entity';
import { EditionsQuery, bookCard } from '../editions/editions.query';
import { RequestsService } from '../requests/requests.service';
import { DirectionsService } from '../directions/directions.service';
import { ProposalsService } from '../proposals/proposals.service';
import { CastingQuery } from '../casting/casting.query';
import { NarratorsQuery } from '../reputation/narrators.query';
import { EngagementService } from '../engagement/engagement.service';

export type SearchTab = 'all' | 'books' | 'narrators' | 'projects' | 'available' | 'requested';

export interface SearchFilters {
  q?: string;
  tab?: SearchTab;
  status?: string[]; // has_edition | in_production | casting_open | awaiting_demand
  genre?: string[];
  style?: string[]; // single | multi | sound_design
  sort?: 'demand' | 'rating' | 'new';
}

/** Read-only projections for discovery screens (home, search, book page). */
@Injectable()
export class DiscoveryService {
  constructor(
    private readonly editionsQuery: EditionsQuery,
    private readonly requests: RequestsService,
    private readonly directions: DirectionsService,
    private readonly proposals: ProposalsService,
    private readonly casting: CastingQuery,
    private readonly narrators: NarratorsQuery,
    private readonly engagement: EngagementService,
    @InjectRepository(Book) private readonly books: Repository<Book>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(BookRequest) private readonly requestRepo: Repository<BookRequest>,
    @InjectRepository(NarratorCall) private readonly calls: Repository<NarratorCall>,
    @InjectRepository(NarratorApplication) private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(ListeningDay) private readonly days: Repository<ListeningDay>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  private publicEditionsWhere() {
    return { moderationStatus: ModerationStatus.VISIBLE, status: Not(In([EditionStatus.CANCELLED, EditionStatus.ARCHIVED, EditionStatus.DRAFT])) };
  }

  async stats() {
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const listeners = await this.days
      .createQueryBuilder('d')
      .select('COUNT(DISTINCT d.userId)', 'n')
      .where('d.day >= :since', { since })
      .getRawOne<{ n: string }>();
    return {
      activeListeners: Number(listeners?.n ?? 0),
      projectsInProduction: await this.editions.count({
        where: { status: In([EditionStatus.SELECTION, EditionStatus.READY_FOR_PRODUCTION, EditionStatus.IN_PRODUCTION, EditionStatus.UNDER_REVIEW]) },
      }),
      publishedEditions: await this.editions.count({ where: { publicationStatus: PublicationStatus.PUBLISHED } }),
    };
  }

  /** Editions listened to most in the last 7 days ("پرشنونده‌های این هفته"). */
  async trending(viewerId: string | null, limit = 8) {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
    const rows = await this.days
      .createQueryBuilder('d')
      .select('d.editionId', 'editionId')
      .addSelect('COUNT(DISTINCT d.userId)', 'n')
      .where('d.day >= :since', { since })
      .groupBy('d.editionId')
      .orderBy('n', 'DESC')
      .limit(limit * 2)
      .getRawMany<{ editionId: string; n: string }>();
    let editions = rows.length ? await this.editions.find({ where: { id: In(rows.map((r) => r.editionId)), publicationStatus: PublicationStatus.PUBLISHED } }) : [];
    if (editions.length < limit) {
      const more = await this.editions.find({
        where: { publicationStatus: PublicationStatus.PUBLISHED, moderationStatus: ModerationStatus.VISIBLE },
        order: { listenerCount: 'DESC' },
        take: limit,
      });
      editions = [...editions, ...more.filter((m) => !editions.some((e) => e.id === m.id))];
    }
    const order = (id: string) => rows.findIndex((r) => r.editionId === id);
    editions.sort((a, b) => (order(a.id) === -1 ? 99 : order(a.id)) - (order(b.id) === -1 ? 99 : order(b.id)));
    // one card per book: its most listened edition represents it
    const seen = new Set<string>();
    editions = editions.filter((e) => (seen.has(e.bookId) ? false : (seen.add(e.bookId), true)));
    const cards = await this.editionsQuery.cards(editions.slice(0, limit), viewerId);
    const counts = await this.editionCountsByBook(cards.map((c) => c.bookId));
    return cards.map((c) => ({ ...c, bookEditionCount: counts.get(c.bookId) ?? 1 }));
  }

  private async editionCountsByBook(bookIds: string[]) {
    const map = new Map<string, number>();
    if (!bookIds.length) return map;
    const rows = await this.editions.find({ where: { bookId: In(bookIds), publicationStatus: PublicationStatus.PUBLISHED }, select: { bookId: true } });
    for (const r of rows) map.set(r.bookId, (map.get(r.bookId) ?? 0) + 1);
    return map;
  }

  /** Editions in casting, selection or production ("پروژه‌های فعال"). */
  async activeProjects(viewerId: string | null, limit = 6) {
    const rows = await this.editions.find({
      where: { status: In([EditionStatus.SELECTION, EditionStatus.READY_FOR_PRODUCTION, EditionStatus.IN_PRODUCTION]), moderationStatus: ModerationStatus.VISIBLE },
      order: { updatedAt: 'DESC' },
      take: limit,
    });
    return this.editionsQuery.cards(rows, viewerId);
  }

  /** The most active open call with community preference and leading audition. */
  async liveProject(viewerId: string | null) {
    const open = await this.calls.find({ where: { status: NarratorCallStatus.OPEN }, order: { closesAt: 'ASC' } });
    if (!open.length) return null;
    const counts = await Promise.all(open.map((c) => this.applications.count({ where: { callId: c.id, status: Not(ApplicationStatus.WITHDRAWN) } })));
    const idx = counts.indexOf(Math.max(...counts));
    const call = open[idx];
    const callView = await this.casting.call(call.id, viewerId);
    const request = await this.requestRepo.findOne({ where: { editionId: call.editionId } });
    const direction = request ? await this.directions.results((await this.directions.byRequest(request.id)).id, viewerId) : null;
    const topAudition = (await this.casting.listApplications(call.id, viewerId, 'top'))[0] ?? null;
    return {
      call: callView,
      applicants: counts[idx],
      demand: request?.supporterCount ?? 0,
      topPreferences: direction?.dimensions
        .filter((d) => d.leader)
        .sort((a, b) => (b.leader?.percent ?? 0) - (a.leader?.percent ?? 0))
        .slice(0, 3)
        .map((d) => ({ dimension: d.label, option: d.leader!.label, percent: d.leader!.percent })) ?? [],
      topAudition,
    };
  }

  async latestAuditions(viewerId: string | null, limit = 3) {
    const rows = await this.applications.find({
      where: { status: In([...COMPETING_STATUSES]), technicalCheck: TechnicalCheck.PASSED, moderationStatus: ModerationStatus.VISIBLE },
      order: { createdAt: 'DESC' },
      take: limit,
    });
    const out: Awaited<ReturnType<CastingQuery['application']>>[] = [];
    for (const r of rows) out.push(await this.casting.application(r.id, viewerId));
    return out;
  }

  async home(viewerId: string | null) {
    const [stats, liveProject, trending, requests, projects, auditions, nowPlaying] = await Promise.all([
      this.stats(),
      this.liveProject(viewerId),
      this.trending(viewerId),
      this.requests.list({ page: 1, limit: 3, sort: 'demand' }, viewerId),
      this.activeProjects(viewerId, 3),
      this.latestAuditions(viewerId),
      viewerId ? this.engagement.nowPlaying(viewerId) : Promise.resolve(null),
    ]);
    return { stats, liveProject, trending, requests: requests.items, projects, auditions, nowPlaying };
  }

  // ---------------- search ----------------

  async search(f: SearchFilters, viewerId: string | null) {
    const q = normalizeSearch(f.q ?? '');
    const like = `%${q}%`;
    const bookQb = this.books
      .createQueryBuilder('b')
      .where('b.moderationStatus = :v', { v: ModerationStatus.VISIBLE })
      .andWhere('b.availability = :a', { a: BookAvailability.LISTED });
    if (q) bookQb.andWhere('b.searchText LIKE :like', { like });
    const books = await bookQb.getMany();
    const filteredBooks = f.genre?.length ? books.filter((b) => b.genres.some((g) => f.genre!.includes(g))) : books;
    const ids = filteredBooks.map((b) => b.id);

    const [editions, activeRequests] = await Promise.all([
      ids.length ? this.editions.find({ where: { bookId: In(ids), ...this.publicEditionsWhere() } }) : Promise.resolve([] as Edition[]),
      ids.length ? this.requestRepo.find({ where: { bookId: In(ids), status: In([...ACTIVE_REQUEST_STATUSES]) } }) : Promise.resolve([] as BookRequest[]),
    ]);
    const calls = editions.length ? await this.calls.find({ where: { editionId: In(editions.map((e) => e.id)) } }) : [];

    const statusOf = (bookId: string) => {
      const eds = editions.filter((e) => e.bookId === bookId);
      const s = new Set<string>();
      if (eds.some((e) => e.publicationStatus === PublicationStatus.PUBLISHED)) s.add('has_edition');
      if (eds.some((e) => [EditionStatus.IN_PRODUCTION, EditionStatus.READY_FOR_PRODUCTION, EditionStatus.UNDER_REVIEW].includes(e.status))) s.add('in_production');
      if (eds.some((e) => calls.some((c) => c.editionId === e.id && c.status === NarratorCallStatus.OPEN))) s.add('casting_open');
      const r = activeRequests.find((x) => x.bookId === bookId);
      if (r && (r.status === BookRequestStatus.OPEN || r.status === BookRequestStatus.GATHERING_DEMAND)) s.add('awaiting_demand');
      return s;
    };
    const styleOf = (bookId: string) => {
      const tags = editions.filter((e) => e.bookId === bookId).flatMap((e) => e.tags).join(' ');
      const s = new Set<string>();
      if (/تک‌?\s?گوینده/.test(tags)) s.add('single');
      if (/چند|دو گوینده|چندصدایی/.test(tags)) s.add('multi');
      if (/طراحی صوتی|سینمایی/.test(tags)) s.add('sound_design');
      return s;
    };
    let matched = filteredBooks;
    if (f.status?.length) matched = matched.filter((b) => f.status!.some((s) => statusOf(b.id).has(s)));
    if (f.style?.length) matched = matched.filter((b) => f.style!.some((s) => styleOf(b.id).has(s)));

    const requestCards = await this.requests.present(activeRequests, books, viewerId);
    const bookResults = await Promise.all(
      matched.map(async (b) => {
        const eds = editions.filter((e) => e.bookId === b.id);
        const published = eds.filter((e) => e.publicationStatus === PublicationStatus.PUBLISHED);
        const best = published.sort((x, y) => y.ratingAverage - x.ratingAverage)[0];
        return {
          book: bookCard(b),
          statuses: [...statusOf(b.id)],
          editionCounts: { published: published.length, forming: eds.length - published.length },
          bestRating: best ? { average: best.ratingAverage, count: best.ratingCount, editionId: best.id } : null,
          request: requestCards.find((r) => r.bookId === b.id) ?? null,
          requestable: rightsAllow(b.rightsStatus, 'collect_demand'),
        };
      }),
    );
    const sorted = bookResults.sort((a, b) => {
      if (f.sort === 'rating') return (b.bestRating?.average ?? 0) - (a.bestRating?.average ?? 0);
      if (f.sort === 'new') return 0;
      return (b.request?.demand.supporters ?? 0) - (a.request?.demand.supporters ?? 0);
    });

    // narrators
    const narratorUsers = q
      ? (await this.users.createQueryBuilder('u').where("u.narratorStatus = 'active'").getMany()).filter((u) => normalizeSearch(u.displayName).includes(q))
      : [];
    const bookAuthorsMatch = matched.length > 0;
    const narratorCards = narratorUsers.length ? await this.narrators.card(narratorUsers.map((u) => u.id)) : [];
    // also narrators credited on matched editions
    const projectCards = await this.editionsQuery.cards(
      editions.filter((e) => [EditionStatus.SELECTION, EditionStatus.READY_FOR_PRODUCTION, EditionStatus.IN_PRODUCTION].includes(e.status)),
      viewerId,
    );
    const creditedNarratorIds = new Set(
      (await this.editionsQuery.cards(editions.filter((e) => e.publicationStatus === PublicationStatus.PUBLISHED))).flatMap((c) => c.narrators.map((n) => n.id)),
    );
    const extraNarrators = bookAuthorsMatch
      ? await this.narrators.card([...creditedNarratorIds].filter((id) => !narratorCards.some((n) => n.id === id)))
      : [];
    const allNarrators = [...narratorCards, ...extraNarrators];

    const counts = {
      all: sorted.length + allNarrators.length + projectCards.length,
      books: sorted.length,
      narrators: allNarrators.length,
      projects: projectCards.length,
      available: sorted.filter((r) => r.editionCounts.published > 0).length,
      requested: sorted.filter((r) => r.request).length,
    };
    const tab = f.tab ?? 'all';
    return {
      query: f.q ?? '',
      counts,
      books: tab === 'all' || tab === 'books' ? sorted : tab === 'available' ? sorted.filter((r) => r.editionCounts.published > 0) : tab === 'requested' ? sorted.filter((r) => r.request) : [],
      narrators: tab === 'all' || tab === 'narrators' ? allNarrators : [],
      projects: tab === 'all' || tab === 'projects' ? projectCards : [],
      openCall: tab === 'all' ? projectCards.find((p) => p.call?.status === NarratorCallStatus.OPEN) ?? null : null,
      suggestions: sorted.length <= 1 ? await this.suggestions(viewerId, matched.map((b) => b.id)) : [],
    };
  }

  /** "شاید این‌ها را هم بخواهید" — popular books, mixing available and requested. */
  async suggestions(viewerId: string | null, exclude: string[] = []) {
    const trending = (await this.trending(viewerId, 4)).filter((t) => !exclude.includes(t.bookId));
    const requested = (await this.requests.list({ page: 1, limit: 4, sort: 'demand' }, viewerId)).items.filter((r) => !exclude.includes(r.bookId));
    return [
      ...trending.slice(0, 2).map((t) => ({ kind: 'edition' as const, edition: t })),
      ...requested.slice(0, 3).map((r) => ({ kind: 'request' as const, request: r })),
    ];
  }

  // ---------------- book page ----------------

  async bookPage(bookId: string, viewerId: string | null) {
    const book = await must(this.books.findOne({ where: { id: bookId, moderationStatus: ModerationStatus.VISIBLE } }), 'book');
    const [editions, request, reviews, proposals] = await Promise.all([
      this.editionsQuery.byBook(bookId, viewerId),
      this.requests.activeForBook(bookId),
      this.engagement.reviews({ bookId }, 4),
      this.proposals.listByBook(bookId, viewerId, 2),
    ]);
    const requestCard = request ? await this.requests.summary(request.id, viewerId) : null;
    const direction = request ? await this.directions.results((await this.directions.byRequest(request.id)).id, viewerId) : null;
    const forming = editions.find((e) => e.status === EditionStatus.SELECTION || e.status === EditionStatus.READY_FOR_PRODUCTION) ?? null;
    return {
      book: { ...bookCard(book), originalTitle: book.originalTitle, description: book.description, publisher: book.publisher, firstPublishedYear: book.firstPublishedYear, localPublishedYear: book.localPublishedYear, isbn: book.isbn, rightsNote: book.rightsNote, language: book.language },
      rights: { status: book.rightsStatus, canProduce: rightsAllow(book.rightsStatus, 'produce'), canRequest: rightsAllow(book.rightsStatus, 'collect_demand') },
      editions,
      counts: {
        published: editions.filter((e) => e.publicationStatus === PublicationStatus.PUBLISHED).length,
        forming: editions.filter((e) => e.publicationStatus !== PublicationStatus.PUBLISHED).length,
        reviews: reviews.total,
        proposals: proposals.total,
      },
      request: requestCard,
      direction,
      formingEdition: forming,
      proposals: proposals.items,
      reviews: reviews.items,
    };
  }
}
