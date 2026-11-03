import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  AgreementStatus,
  BookRequestStatus,
  EditionNarratorStatus,
  EditionStatus,
  EpisodeStatus,
  ModerationStatus,
  NarratorCallStatus,
  PublicationStatus,
  assertCanComplete,
  assertCanPublishEdition,
  assertCanStartProduction,
  assertValidPricing,
  bookRequestMachine,
  editionMachine,
  invariant,
  narratorCallMachine,
  publicationBlockers,
  publicationMachine,
} from '@nava/domain';
import { EpisodeReleaseService } from '../production/episode-release.service';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { Edition, EditionNarrator, EditionStatusChange } from './entities/edition.entities';
import { Book } from '../books/entities/book.entity';
import { BookRequest } from '../requests/entities/request.entities';
import { Episode } from '../production/entities/production.entities';
import { NarratorCall } from '../casting/entities/casting.entities';
import { RevenueAgreement } from '../finance/entities/finance.entities';
import { PricingDto, UpdateEditionDto } from './dto/editions.dto';

/** Edition lifecycle & publication commands (editorial). */
@Injectable()
export class EditionsService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly release: EpisodeReleaseService,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(EditionStatusChange)
    private readonly changes: Repository<EditionStatusChange>,
  ) {}

  /** Production-dimension transition with audit trail. */
  async transition(tx: Tx, e: Edition, to: EditionStatus, actorId: string | null, reason?: string) {
    const from = e.status;
    e.status = editionMachine.assert(from, to);
    e.statusReason = reason ?? e.statusReason;
    await tx.repo(Edition).save(e);
    await tx.repo(EditionStatusChange).save({
      editionId: e.id,
      dimension: 'production',
      fromStatus: from,
      toStatus: to,
      reason: reason ?? null,
      actorId,
    });
  }

  async publicationTransition(
    tx: Tx,
    e: Edition,
    to: PublicationStatus,
    actorId: string | null,
    reason?: string,
  ) {
    const from = e.publicationStatus;
    e.publicationStatus = publicationMachine.assert(from, to);
    await tx.repo(Edition).save(e);
    await tx.repo(EditionStatusChange).save({
      editionId: e.id,
      dimension: 'publication',
      fromStatus: from,
      toStatus: to,
      reason: reason ?? null,
      actorId,
    });
  }

  async activeNarratorIds(tx: Tx, editionId: string) {
    const rows = await tx
      .repo(EditionNarrator)
      .find({ where: { editionId, status: EditionNarratorStatus.ACTIVE } });
    return rows.map((r) => r.userId);
  }

  async update(editionId: string, dto: UpdateEditionDto) {
    const e = await must(this.editions.findOne({ where: { id: editionId } }), 'edition');
    Object.assign(e, {
      ...dto,
      productionDeadline: dto.productionDeadline
        ? new Date(dto.productionDeadline)
        : e.productionDeadline,
      releaseSchedule: dto.releaseSchedule ?? e.releaseSchedule,
    });
    return this.editions.save(e);
  }

  async setPricing(editionId: string, dto: PricingDto) {
    assertValidPricing(dto);
    const e = await must(this.editions.findOne({ where: { id: editionId } }), 'edition');
    Object.assign(e, dto);
    return this.editions.save(e);
  }

  /** Narrators chosen + contract signed → production starts. */
  startProduction(actor: AuthUser, editionId: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      const book = await tx.repo(Book).findOneByOrFail({ id: e.bookId });
      const agreement = await tx
        .repo(RevenueAgreement)
        .findOne({ where: { editionId, status: AgreementStatus.ACTIVE } });
      assertCanStartProduction({
        edition: e,
        rightsStatus: book.rightsStatus,
        activeNarrators: (await this.activeNarratorIds(tx, editionId)).length,
        hasActiveRevenueAgreement: !!agreement && !!agreement.signedAt,
        episodeCount: await tx.repo(Episode).count({ where: { editionId } }),
      });
      await this.transition(tx, e, EditionStatus.IN_PRODUCTION, actor.id);
      e.productionStartedAt = new Date();
      await tx.repo(Edition).save(e);
      if (e.requestId) {
        const r = await tx.repo(BookRequest).findOneByOrFail({ id: e.requestId });
        if (bookRequestMachine.can(r.status, BookRequestStatus.IN_PRODUCTION)) {
          r.status = BookRequestStatus.IN_PRODUCTION;
          r.statusChangedAt = new Date();
          await tx.repo(BookRequest).save(r);
        }
      }
      tx.emit('EditionProductionStarted', { editionId }, actor.id);
      return e;
    });
  }

  /** Publication blockers are computed by the domain; the admin panel shows them. */
  async publishCheck(editionId: string) {
    const e = await must(this.editions.findOne({ where: { id: editionId } }), 'edition');
    return this.uow.run(async (tx) => {
      const blockers = publicationBlockers(await this.publishInput(tx, e));
      return { blockers, canPublish: blockers.length === 0 };
    });
  }

  private async publishInput(tx: Tx, e: Edition) {
    const book = await tx.repo(Book).findOneByOrFail({ id: e.bookId });
    const releasable = await tx.repo(Episode).count({
      where: { editionId: e.id, status: In([EpisodeStatus.APPROVED, EpisodeStatus.PUBLISHED]) },
    });
    let priceIsValid = true;
    try {
      assertValidPricing(e);
    } catch {
      priceIsValid = false;
    }
    return {
      edition: e,
      rightsStatus: book.rightsStatus,
      activeNarrators: (await this.activeNarratorIds(tx, e.id)).length,
      releasableEpisodes: releasable,
      priceIsValid,
      isModerationBlocked: e.moderationStatus !== ModerationStatus.VISIBLE,
    };
  }

  /**
   * Publishes the edition (available to listeners) and releases approved
   * episodes that are due. The originating request is fulfilled.
   */
  publish(actor: AuthUser, editionId: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      const input = await this.publishInput(tx, e);
      assertCanPublishEdition(input);
      await this.publicationTransition(tx, e, PublicationStatus.PUBLISHED, actor.id);
      e.publishedAt = e.publishedAt ?? new Date();
      await tx.repo(Edition).save(e);

      const now = new Date();
      const approved = await tx
        .repo(Episode)
        .find({ where: { editionId, status: EpisodeStatus.APPROVED } });
      for (const ep of approved.filter(
        (x) => !x.scheduledPublishAt || x.scheduledPublishAt <= now,
      )) {
        await this.release.releaseInTx(tx, ep, actor.id);
      }
      if (e.requestId) {
        const r = await tx.repo(BookRequest).findOneByOrFail({ id: e.requestId });
        if (bookRequestMachine.can(r.status, BookRequestStatus.FULFILLED)) {
          r.status = BookRequestStatus.FULFILLED;
          r.statusChangedAt = new Date();
          await tx.repo(BookRequest).save(r);
        }
      }
      tx.emit('EditionPublished', { editionId, bookId: e.bookId }, actor.id);
      return e;
    });
  }

  suspend(actor: AuthUser, editionId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      await this.publicationTransition(tx, e, PublicationStatus.SUSPENDED, actor.id, reason);
      tx.emit('EditionSuspended', { editionId, reason }, actor.id);
      return e;
    });
  }

  reinstate(actor: AuthUser, editionId: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      invariant(
        e.publicationStatus === PublicationStatus.SUSPENDED,
        'edition.not_suspended',
        'edition is not suspended',
      );
      assertCanPublishEdition({
        ...(await this.publishInput(tx, e)),
        edition: { ...e, publicationStatus: PublicationStatus.UNPUBLISHED },
      });
      await this.publicationTransition(tx, e, PublicationStatus.PUBLISHED, actor.id, 'reinstated');
      return e;
    });
  }

  withdraw(actor: AuthUser, editionId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      await this.publicationTransition(tx, e, PublicationStatus.WITHDRAWN, actor.id, reason);
      return e;
    });
  }

  /** All episodes delivered → final edition review. */
  submitForFinalReview(actor: AuthUser, editionId: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      const pending = await tx.repo(Episode).count({
        where: {
          editionId,
          status: In([
            EpisodeStatus.NOT_STARTED,
            EpisodeStatus.UPLOADED,
            EpisodeStatus.PROCESSING,
            EpisodeStatus.PROCESSING_FAILED,
            EpisodeStatus.PROCESSED,
            EpisodeStatus.REVISION_REQUIRED,
            EpisodeStatus.REJECTED,
          ]),
        },
      });
      invariant(
        pending === 0,
        'edition.episodes_not_delivered',
        'all episodes must be delivered before the final review',
        { pending },
      );
      await this.transition(tx, e, EditionStatus.UNDER_REVIEW, actor.id);
      return e;
    });
  }

  complete(actor: AuthUser, editionId: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      const total = await tx.repo(Episode).count({ where: { editionId } });
      const published = await tx
        .repo(Episode)
        .count({ where: { editionId, status: EpisodeStatus.PUBLISHED } });
      assertCanComplete({ edition: e, totalEpisodes: total, publishedEpisodes: published });
      await this.transition(tx, e, EditionStatus.COMPLETED, actor.id);
      e.completedAt = new Date();
      await tx.repo(Edition).save(e);
      tx.emit('EditionCompleted', { editionId, bookId: e.bookId }, actor.id);
      return e;
    });
  }

  /** Cancellation keeps the demand: the request goes back to gathering. */
  cancel(actor: AuthUser, editionId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      await this.transition(tx, e, EditionStatus.CANCELLED, actor.id, reason);
      if (
        e.publicationStatus === PublicationStatus.PUBLISHED ||
        e.publicationStatus === PublicationStatus.SUSPENDED
      ) {
        await this.publicationTransition(tx, e, PublicationStatus.WITHDRAWN, actor.id, reason);
      }
      const calls = await tx.repo(NarratorCall).find({ where: { editionId } });
      for (const c of calls) {
        if (narratorCallMachine.can(c.status, NarratorCallStatus.CANCELLED)) {
          c.status = NarratorCallStatus.CANCELLED;
          await tx.repo(NarratorCall).save(c);
        }
      }
      if (e.requestId) {
        const r = await tx.repo(BookRequest).findOneByOrFail({ id: e.requestId });
        if (bookRequestMachine.can(r.status, BookRequestStatus.GATHERING_DEMAND)) {
          r.status = BookRequestStatus.GATHERING_DEMAND;
          r.editionId = null;
          r.statusReason = reason;
          r.statusChangedAt = new Date();
          await tx.repo(BookRequest).save(r);
        }
      }
      tx.emit('EditionCancelled', { editionId, reason }, actor.id);
      return e;
    });
  }

  archive(actor: AuthUser, editionId: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      await this.transition(tx, e, EditionStatus.ARCHIVED, actor.id);
      return e;
    });
  }

  /** A narrator leaves the production; a published edition must keep at least one. */
  removeNarrator(actor: AuthUser, editionId: string, userId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      const row = await must(
        tx
          .repo(EditionNarrator)
          .findOne({ where: { editionId, userId, status: EditionNarratorStatus.ACTIVE } }),
        'edition narrator',
      );
      const remaining = (await this.activeNarratorIds(tx, editionId)).filter((id) => id !== userId);
      if (e.publicationStatus === PublicationStatus.PUBLISHED) {
        invariant(
          remaining.length >= 1,
          'edition.last_narrator',
          'a published edition must keep at least one narrator',
        );
      }
      row.status = EditionNarratorStatus.REMOVED;
      row.removedAt = new Date();
      await tx.repo(EditionNarrator).save(row);
      await tx.repo(EditionStatusChange).save({
        editionId,
        dimension: 'production',
        fromStatus: e.status,
        toStatus: e.status,
        reason: `narrator removed: ${reason}`,
        actorId: actor.id,
      });
      return { remaining: remaining.length };
    });
  }

  history(editionId: string) {
    return this.changes.find({ where: { editionId }, order: { createdAt: 'DESC' } });
  }

  adminList(status?: EditionStatus) {
    return this.editions.find({
      where: status ? { status } : {},
      order: { updatedAt: 'DESC' },
      take: 200,
    });
  }
}
