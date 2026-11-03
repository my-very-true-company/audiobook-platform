import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import {
  ACTIVE_REQUEST_STATUSES,
  BookAvailability,
  BookRequestStatus,
  DEFAULT_DEMAND_POLICY,
  FollowTarget,
  ModerationStatus,
  ProposalKind,
  assertCanOpenRequest,
  assertCanSupport,
  assertCanWithdrawSupport,
  bookRequestMachine,
  crossedMilestones,
  demandProgress,
  demandScore,
  invariant,
  isRequestActive,
  requestJourneyStage,
  statusAfterSupportChange,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { pageArgs } from 'src/shared/utils/pagination';
import { AuthUser } from 'src/shared/types/auth-user';
import {
  BookRequest,
  DemandMilestone,
  RequestSupport,
  SupportStatus,
} from './entities/request.entities';
import { Book } from '../books/entities/book.entity';
import { Follow } from '../engagement/entities/engagement.entities';
import { DirectionsService } from '../directions/directions.service';
import { ProposalsService } from '../proposals/proposals.service';
import { UsersDirectory } from '../users/users-directory.service';
import { ListRequestsQueryDto, SupportBookDto } from './dto/requests.dto';

@Injectable()
export class RequestsService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly directions: DirectionsService,
    private readonly proposals: ProposalsService,
    private readonly directory: UsersDirectory,
    @InjectRepository(BookRequest) private readonly requests: Repository<BookRequest>,
    @InjectRepository(RequestSupport) private readonly supports: Repository<RequestSupport>,
    @InjectRepository(DemandMilestone) private readonly milestones: Repository<DemandMilestone>,
    @InjectRepository(Book) private readonly books: Repository<Book>,
  ) {}

  async activeForBook(bookId: string) {
    return this.requests.findOne({ where: { bookId, status: In([...ACTIVE_REQUEST_STATUSES]) } });
  }

  /** Finds the book's active request or opens one (only one active per book). */
  private async openOrGet(
    tx: Tx,
    book: Book,
    actorId: string,
  ): Promise<{ request: BookRequest; created: boolean }> {
    const existing = await tx.repo(BookRequest).find({ where: { bookId: book.id } });
    const active = existing.find((r) => isRequestActive(r.status));
    if (active) return { request: active, created: false };
    assertCanOpenRequest(existing.map((r) => r.status));
    const request = await tx.repo(BookRequest).save(
      tx.repo(BookRequest).create({
        bookId: book.id,
        status: BookRequestStatus.OPEN,
        supporterCount: 0,
        demandTarget: DEFAULT_DEMAND_POLICY.defaultTarget,
        createdById: actorId,
        statusChangedAt: new Date(),
      }),
    );
    await this.directions.ensureForRequest(tx, request);
    return { request, created: true };
  }

  /**
   * The user joins the collective demand for a book. Never creates an order.
   * Preferences and an own proposal are optional extras of the same action.
   */
  async support(actor: AuthUser, bookId: string, dto: SupportBookDto = {}) {
    const result = await this.uow.run(async (tx) => {
      const book = await must(tx.repo(Book).findOne({ where: { id: bookId } }), 'book');
      invariant(
        book.availability === BookAvailability.LISTED &&
          book.moderationStatus === ModerationStatus.VISIBLE,
        'request.book_not_requestable',
        'this book cannot be requested',
      );
      const { request, created } = await this.openOrGet(tx, book, actor.id);

      const supportRepo = tx.repo(RequestSupport);
      const existing = await supportRepo.findOne({
        where: { requestId: request.id, userId: actor.id },
      });
      assertCanSupport(request, existing?.status === SupportStatus.ACTIVE);
      if (existing) {
        existing.status = SupportStatus.ACTIVE;
        existing.withdrawnAt = null;
        await supportRepo.save(existing);
      } else {
        await supportRepo.save(supportRepo.create({ requestId: request.id, userId: actor.id }));
      }

      const before = request.supporterCount;
      await this.recount(tx, request);
      await this.follow(tx, actor.id, request.id);

      if (created || before === 0) {
        tx.emit('BookRequested', { requestId: request.id, bookId, userId: actor.id }, actor.id);
      }
      tx.emit(
        'DemandIncreased',
        { requestId: request.id, bookId, supporters: request.supporterCount },
        actor.id,
      );
      for (const m of crossedMilestones(before, request.supporterCount, request.demandTarget)) {
        const already = await tx
          .repo(DemandMilestone)
          .exist({ where: { requestId: request.id, threshold: m } });
        if (!already) {
          await tx
            .repo(DemandMilestone)
            .save({ requestId: request.id, threshold: m, isTarget: m === request.demandTarget });
          tx.emit('DemandMilestoneReached', {
            requestId: request.id,
            bookId,
            milestone: m,
            target: request.demandTarget,
          });
        }
      }

      const direction = await this.directions.ensureForRequest(tx, request);
      if (dto.preferences?.length) {
        await this.directions.voteInTx(tx, actor, direction.id, dto.preferences);
      }
      if (dto.proposal) {
        await this.proposals.createInTx(
          tx,
          actor,
          direction.id,
          {
            description: dto.proposal,
            optionChoices: Object.fromEntries(
              (dto.preferences ?? []).map((p) => [p.dimensionKey, p.optionKey]),
            ),
          },
          ProposalKind.COMMUNITY,
        );
      }
      return request;
    });
    return this.summary(result.id, actor.id);
  }

  /** Withdraw ("بازگردانی") — demand is interest, it can be taken back. */
  async withdraw(actor: AuthUser, requestId: string) {
    await this.uow.run(async (tx) => {
      const request = await must(
        tx.repo(BookRequest).findOne({ where: { id: requestId } }),
        'request',
      );
      const support = await tx
        .repo(RequestSupport)
        .findOne({ where: { requestId, userId: actor.id } });
      assertCanWithdrawSupport(request, support?.status === SupportStatus.ACTIVE);
      support!.status = SupportStatus.WITHDRAWN;
      support!.withdrawnAt = new Date();
      await tx.repo(RequestSupport).save(support!);
      await this.recount(tx, request);
      tx.emit(
        'RequestSupportWithdrawn',
        { requestId, bookId: request.bookId, userId: actor.id },
        actor.id,
      );
    });
    return this.summary(requestId, actor.id);
  }

  /** The cached counter is always re-derived from the support rows. */
  private async recount(tx: Tx, request: BookRequest) {
    request.supporterCount = await tx.repo(RequestSupport).count({
      where: { requestId: request.id, status: SupportStatus.ACTIVE },
    });
    const next = statusAfterSupportChange(request);
    if (next !== request.status) {
      bookRequestMachine.assert(request.status, next);
      request.status = next;
      request.statusChangedAt = new Date();
    }
    await tx.repo(BookRequest).save(request);
  }

  private async follow(tx: Tx, userId: string, requestId: string) {
    const exists = await tx.repo(Follow).exist({
      where: { userId, targetType: FollowTarget.BOOK_REQUEST, targetId: requestId },
    });
    if (!exists)
      await tx
        .repo(Follow)
        .save({ userId, targetType: FollowTarget.BOOK_REQUEST, targetId: requestId });
  }

  async summary(requestId: string, viewerId: string | null) {
    const request = await must(this.requests.findOne({ where: { id: requestId } }), 'request');
    const book = await this.books.findOneByOrFail({ id: request.bookId });
    return (await this.present([request], [book], viewerId))[0];
  }

  /** Read model used by cards, the request page and the book page. */
  async present(requests: BookRequest[], books: Book[], viewerId: string | null) {
    if (!requests.length) return [];
    const ids = requests.map((r) => r.id);
    const [mine, recent, milestones] = await Promise.all([
      viewerId
        ? this.supports.find({
            where: { requestId: In(ids), userId: viewerId, status: SupportStatus.ACTIVE },
          })
        : Promise.resolve([] as RequestSupport[]),
      this.supports.find({
        where: { requestId: In(ids), status: SupportStatus.ACTIVE },
        order: { updatedAt: 'DESC' },
        take: 5 * ids.length,
      }),
      this.milestones.find({ where: { requestId: In(ids) }, order: { threshold: 'ASC' } }),
    ]);
    const users = await this.directory.map(recent.map((s) => s.userId));
    return requests.map((r) => {
      const book = books.find((b) => b.id === r.bookId)!;
      return {
        id: r.id,
        bookId: r.bookId,
        status: r.status,
        stage: requestJourneyStage({
          status: r.status,
          supporterCount: r.supporterCount,
          rightsStatus: book.rightsStatus,
        }),
        rightsStatus: book.rightsStatus,
        rightsNote: book.rightsNote,
        demand: demandProgress(r),
        editionId: r.editionId,
        createdAt: r.createdAt,
        statusChangedAt: r.statusChangedAt,
        milestones: milestones
          .filter((m) => m.requestId === r.id)
          .map((m) => ({ threshold: m.threshold, reachedAt: m.createdAt, isTarget: m.isTarget })),
        recentSupporters: recent
          .filter((s) => s.requestId === r.id)
          .slice(0, 5)
          .map((s) => users.get(s.userId))
          .filter(Boolean),
        viewerSupports: mine.some((m) => m.requestId === r.id),
        book: {
          id: book.id,
          title: book.title,
          author: book.author,
          translator: book.translator,
          publisher: book.publisher,
          localPublishedYear: book.localPublishedYear,
          coverUrl: book.coverUrl,
          coverTone: book.coverTone,
          genres: book.genres,
        },
      };
    });
  }

  /** Ranked list of requested books ("خیلی‌ها منتظرشان هستند"). */
  async list(q: ListRequestsQueryDto, viewerId: string | null) {
    const { skip, take, page, limit } = pageArgs(q);
    const statuses = q.status
      ? [q.status]
      : [
          BookRequestStatus.OPEN,
          BookRequestStatus.GATHERING_DEMAND,
          BookRequestStatus.DIRECTION_ACTIVE,
        ];
    const all = await this.requests.find({ where: { status: In(statuses) } });
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const recentCounts = await this.supports
      .createQueryBuilder('s')
      .select('s.requestId', 'requestId')
      .addSelect('COUNT(*)', 'n')
      .where('s.status = :st', { st: SupportStatus.ACTIVE })
      .andWhere('s.createdAt > :d', { d: weekAgo })
      .groupBy('s.requestId')
      .getRawMany<{ requestId: string; n: string }>();
    const recentOf = (id: string) => Number(recentCounts.find((c) => c.requestId === id)?.n ?? 0);
    const sorted = [...all].sort((a, b) => {
      if (q.sort === 'new') return b.createdAt.getTime() - a.createdAt.getTime();
      if (q.sort === 'progress')
        return b.supporterCount / b.demandTarget - a.supporterCount / a.demandTarget;
      return (
        demandScore({
          supporterCount: b.supporterCount,
          supportersLast7Days: recentOf(b.id),
          demandTarget: b.demandTarget,
        }) -
        demandScore({
          supporterCount: a.supporterCount,
          supportersLast7Days: recentOf(a.id),
          demandTarget: a.demandTarget,
        })
      );
    });
    const slice = sorted.slice(skip, skip + take);
    const books = await this.books.find({ where: { id: In(slice.map((r) => r.bookId)) } });
    const visible = slice.filter(
      (r) => books.find((b) => b.id === r.bookId)?.moderationStatus === ModerationStatus.VISIBLE,
    );
    return { items: await this.present(visible, books, viewerId), total: all.length, page, limit };
  }

  /** Requests the viewer supports (library "followed" tab, account). */
  async mine(userId: string) {
    const rows = await this.supports.find({ where: { userId, status: SupportStatus.ACTIVE } });
    const requests = await this.requests.find({ where: { id: In(rows.map((r) => r.requestId)) } });
    const books = await this.books.find({ where: { id: In(requests.map((r) => r.bookId)) } });
    return this.present(requests, books, userId);
  }

  // ---------------- admin ----------------

  async setTarget(requestId: string, target: number) {
    const r = await must(this.requests.findOne({ where: { id: requestId } }), 'request');
    r.demandTarget = target;
    await this.requests.save(r);
    return r;
  }

  close(actor: AuthUser, requestId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const r = await must(tx.repo(BookRequest).findOne({ where: { id: requestId } }), 'request');
      r.status = bookRequestMachine.assert(r.status, BookRequestStatus.CLOSED);
      r.statusReason = reason;
      r.statusChangedAt = new Date();
      return tx.repo(BookRequest).save(r);
    });
  }

  async adminList(status?: BookRequestStatus) {
    const rows = await this.requests.find({
      where: status ? { status } : {},
      order: { supporterCount: 'DESC' },
      take: 200,
    });
    const books = await this.books.find({ where: { id: In(rows.map((r) => r.bookId)) } });
    return this.present(rows, books, null);
  }

  async recentSupportersCount(requestId: string, days: number) {
    return this.supports.count({
      where: {
        requestId,
        status: SupportStatus.ACTIVE,
        createdAt: MoreThan(new Date(Date.now() - days * 86_400_000)),
      },
    });
  }
}
