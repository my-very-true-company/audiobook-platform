import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  DomainError,
  EditionNarratorStatus,
  EpisodeStatus,
  ProcessingJobStatus,
  ProductionContext,
  ReviewDecision,
  RevisionStatus,
  assertCanReview,
  assertCanSubmitForReview,
  assertCanUpload,
  episodeMachine,
  hasPermission,
  Permission,
  invariant,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import {
  Episode,
  EpisodeRevision,
  EpisodeStatusChange,
  ProcessingReport,
  ProductionMessage,
} from './entities/production.entities';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { Book } from '../books/entities/book.entity';
import { ProcessingJob, ProcessingJobKind, UploadPurpose } from '../media/entities/media.entities';
import { MediaRegistry } from '../media/media.registry';
import { ProcessingRunner } from '../media/processing.runner';
import { EpisodeReleaseService } from './episode-release.service';
import { EpisodeAdminDto, EpisodeInfoDto, PlanEpisodesDto } from './dto/production.dto';

@Injectable()
export class ProductionService implements OnModuleInit {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly registry: MediaRegistry,
    private readonly runner: ProcessingRunner,
    private readonly release: EpisodeReleaseService,
    @InjectRepository(Episode) private readonly episodes: Repository<Episode>,
    @InjectRepository(EpisodeRevision) private readonly revisions: Repository<EpisodeRevision>,
    @InjectRepository(ProductionMessage) private readonly messages: Repository<ProductionMessage>,
    @InjectRepository(ProcessingJob) private readonly jobs: Repository<ProcessingJob>,
  ) {}

  onModuleInit() {
    this.registry.onUpload(UploadPurpose.EPISODE, {
      authorize: async (actor, episodeId, context) => {
        await this.uow.run(async (tx) => {
          const ep = await must(tx.repo(Episode).findOne({ where: { id: episodeId ?? '' } }), 'episode');
          assertCanUpload(actor.id, ep, await this.context(tx, ep.editionId), {
            isRevisionOfPublished: ep.status === EpisodeStatus.PUBLISHED,
            revisionReason: typeof context?.revisionReason === 'string' ? context.revisionReason : undefined,
          });
        });
      },
      completed: async (tx, actor, session, asset) => {
        const ep = await tx.repo(Episode).findOneByOrFail({ id: session.contextId! });
        const last = await tx.repo(EpisodeRevision).findOne({ where: { episodeId: ep.id }, order: { revisionNumber: 'DESC' } });
        const revision = await tx.repo(EpisodeRevision).save(
          tx.repo(EpisodeRevision).create({
            episodeId: ep.id,
            revisionNumber: (last?.revisionNumber ?? 0) + 1,
            status: RevisionStatus.PROCESSING,
            uploadedById: actor.id,
            originalAssetId: asset.id,
            narratorIds: [actor.id],
            revisionReason: typeof session.context?.revisionReason === 'string' ? session.context.revisionReason : null,
          }),
        );
        if (last && last.id !== ep.publishedRevisionId && last.status !== RevisionStatus.SUPERSEDED) {
          await tx.repo(EpisodeRevision).update(last.id, { status: RevisionStatus.SUPERSEDED });
        }
        await this.move(tx, ep, EpisodeStatus.UPLOADED, actor.id, revision.revisionReason);
        ep.activeRevisionId = revision.id;
        await tx.repo(Episode).save(ep);
        tx.emit('EpisodeUploaded', { episodeId: ep.id, editionId: ep.editionId, revisionId: revision.id, narratorId: actor.id }, actor.id);
        return { kind: ProcessingJobKind.EPISODE_MASTER, subjectId: revision.id };
      },
    });

    this.registry.onProcessed(ProcessingJobKind.EPISODE_MASTER, {
      started: async (tx, revisionId) => {
        const { ep } = await this.byRevision(tx, revisionId);
        if (ep.status === EpisodeStatus.UPLOADED || ep.status === EpisodeStatus.PROCESSING_FAILED) {
          await this.move(tx, ep, EpisodeStatus.PROCESSING, null);
        }
      },
      succeeded: async (tx, revisionId, _original, out, renditions) => {
        const { ep, rev } = await this.byRevision(tx, revisionId);
        const report: ProcessingReport = {
          loudnessBefore: out.loudnessBefore,
          loudnessAfter: out.loudnessAfter,
          durationSec: out.probe.durationSeconds,
          sampleRate: out.probe.sampleRate,
          bitDepth: out.probe.bitDepth,
          format: out.probe.format,
          findings: out.findings,
        };
        Object.assign(rev, {
          status: RevisionStatus.PROCESSED,
          masterAssetId: renditions.master ?? null,
          streamHqAssetId: renditions.stream_hq ?? null,
          streamLqAssetId: renditions.stream_lq ?? null,
          processingReport: report,
        });
        await tx.repo(EpisodeRevision).save(rev);
        // a revision of a published episode keeps the published duration until released
        if (!ep.publishedRevisionId) ep.durationSec = out.probe.durationSeconds;
        await this.move(tx, ep, EpisodeStatus.PROCESSED, null);
      },
      failed: async (tx, revisionId, _original, reason) => {
        const { ep, rev } = await this.byRevision(tx, revisionId);
        rev.status = RevisionStatus.PROCESSING_FAILED;
        rev.processingReport = { ...(rev.processingReport ?? { loudnessBefore: null, loudnessAfter: null, durationSec: 0, sampleRate: 0, bitDepth: null, format: '', findings: [] }), error: reason };
        await tx.repo(EpisodeRevision).save(rev);
        if (episodeMachine.can(ep.status, EpisodeStatus.PROCESSING_FAILED)) {
          await this.move(tx, ep, EpisodeStatus.PROCESSING_FAILED, null, reason);
        }
      },
    });
  }

  private async byRevision(tx: Tx, revisionId: string | null) {
    const rev = await tx.repo(EpisodeRevision).findOneByOrFail({ id: revisionId! });
    const ep = await tx.repo(Episode).findOneByOrFail({ id: rev.episodeId });
    return { ep, rev };
  }

  async context(tx: Tx, editionId: string): Promise<ProductionContext> {
    const edition = await tx.repo(Edition).findOneByOrFail({ id: editionId });
    const book = await tx.repo(Book).findOneByOrFail({ id: edition.bookId });
    const narrators = await tx.repo(EditionNarrator).find({ where: { editionId, status: EditionNarratorStatus.ACTIVE } });
    return {
      editionStatus: edition.status,
      publicationStatus: edition.publicationStatus,
      rightsStatus: book.rightsStatus,
      activeNarratorIds: narrators.map((n) => n.userId),
    };
  }

  /** The single place episode status changes (validated + audited). */
  private async move(tx: Tx, ep: Episode, to: EpisodeStatus, actorId: string | null, note?: string | null) {
    const from = ep.status;
    ep.status = episodeMachine.assert(from, to);
    await tx.repo(Episode).save(ep);
    await tx.repo(EpisodeStatusChange).save({ episodeId: ep.id, fromStatus: from, toStatus: to, actorId, note: note ?? null });
  }

  // ---------------- editorial planning ----------------

  planEpisodes(editionId: string, dto: PlanEpisodesDto) {
    return this.uow.run(async (tx) => {
      await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      const narrators = (await this.context(tx, editionId)).activeNarratorIds;
      const created: Episode[] = [];
      for (const p of dto.episodes) {
        const exists = await tx.repo(Episode).exist({ where: { editionId, number: p.number } });
        invariant(!exists, 'episode.number_taken', `episode ${p.number} already exists`);
        for (const n of p.assignedNarratorIds ?? []) {
          invariant(narrators.includes(n), 'episode.assignee_not_narrator', 'assignees must be narrators of this edition');
        }
        created.push(
          await tx.repo(Episode).save(
            tx.repo(Episode).create({
              editionId,
              number: p.number,
              title: p.title,
              sourceLabel: p.sourceLabel ?? null,
              dueDate: p.dueDate ? new Date(p.dueDate) : null,
              scheduledPublishAt: p.scheduledPublishAt ? new Date(p.scheduledPublishAt) : null,
              assignedNarratorIds: p.assignedNarratorIds ?? [],
            }),
          ),
        );
      }
      const total = await tx.repo(Episode).count({ where: { editionId } });
      await tx.repo(Edition).update(editionId, { plannedEpisodeCount: total });
      return created;
    });
  }

  async adminUpdateEpisode(episodeId: string, dto: EpisodeAdminDto) {
    const ep = await must(this.episodes.findOne({ where: { id: episodeId } }), 'episode');
    if (dto.title !== undefined) ep.title = dto.title;
    if (dto.dueDate !== undefined) ep.dueDate = new Date(dto.dueDate);
    if (dto.scheduledPublishAt !== undefined) ep.scheduledPublishAt = new Date(dto.scheduledPublishAt);
    if (dto.assignedNarratorIds !== undefined) ep.assignedNarratorIds = dto.assignedNarratorIds;
    return this.episodes.save(ep);
  }

  // ---------------- narrator workflow ----------------

  private async requireEditionNarrator(tx: Tx, actor: AuthUser, editionId: string) {
    const ctx = await this.context(tx, editionId);
    if (!ctx.activeNarratorIds.includes(actor.id)) {
      throw new DomainError('FORBIDDEN', 'episode.not_edition_narrator', 'only narrators of this edition can do this');
    }
    return ctx;
  }

  /** Chapter info; published episodes only change through a new revision. */
  updateInfo(actor: AuthUser, episodeId: string, dto: EpisodeInfoDto) {
    return this.uow.run(async (tx) => {
      const ep = await must(tx.repo(Episode).findOne({ where: { id: episodeId } }), 'episode');
      const ctx = await this.requireEditionNarrator(tx, actor, ep.editionId);
      invariant(
        [EpisodeStatus.UPLOADED, EpisodeStatus.PROCESSING, EpisodeStatus.PROCESSED, EpisodeStatus.PROCESSING_FAILED, EpisodeStatus.REVISION_REQUIRED].includes(ep.status),
        'episode.info_locked',
        'chapter info can only change while the chapter is being prepared',
      );
      if (dto.title !== undefined) ep.title = dto.title;
      if (dto.markers !== undefined) ep.markers = [...dto.markers].sort((a, b) => a.atSec - b.atSec);
      await tx.repo(Episode).save(ep);
      if (dto.coNarratorIds !== undefined && ep.activeRevisionId) {
        for (const id of dto.coNarratorIds) {
          invariant(ctx.activeNarratorIds.includes(id), 'episode.co_narrator_invalid', 'co-narrators must be narrators of this edition');
        }
        await tx.repo(EpisodeRevision).update(ep.activeRevisionId, { narratorIds: [...new Set([actor.id, ...dto.coNarratorIds])] });
      }
      return ep;
    });
  }

  submitForReview(actor: AuthUser, episodeId: string) {
    return this.uow.run(async (tx) => {
      const ep = await must(tx.repo(Episode).findOne({ where: { id: episodeId } }), 'episode');
      assertCanSubmitForReview(actor.id, ep, await this.context(tx, ep.editionId));
      await this.move(tx, ep, EpisodeStatus.READY_FOR_REVIEW, actor.id);
      if (ep.activeRevisionId) {
        await tx.repo(EpisodeRevision).update(ep.activeRevisionId, { status: RevisionStatus.IN_REVIEW, submittedAt: new Date() });
      }
      tx.emit('EpisodeSubmittedForReview', { episodeId, editionId: ep.editionId }, actor.id);
      return ep;
    });
  }

  async retryProcessing(actor: AuthUser, episodeId: string) {
    const ep = await must(this.episodes.findOne({ where: { id: episodeId } }), 'episode');
    await this.uow.run((tx) => this.requireEditionNarrator(tx, actor, ep.editionId));
    invariant(ep.status === EpisodeStatus.PROCESSING_FAILED, 'episode.not_failed', 'processing has not failed');
    const rev = await this.revisions.findOneByOrFail({ id: ep.activeRevisionId! });
    const job = await must(
      this.jobs.findOne({ where: { assetId: rev.originalAssetId!, status: ProcessingJobStatus.FAILED }, order: { createdAt: 'DESC' } }),
      'job',
    );
    return this.runner.retry(job.id);
  }

  async postMessage(actor: AuthUser, editionId: string, body: string, episodeId?: string) {
    await this.uow.run(async (tx) => {
      const ctx = await this.context(tx, editionId);
      const edition = await tx.repo(Edition).findOneByOrFail({ id: editionId });
      const allowed =
        ctx.activeNarratorIds.includes(actor.id) ||
        edition.qualityReviewerId === actor.id ||
        hasPermission(actor, Permission.EDITION_MANAGE);
      if (!allowed) throw new DomainError('FORBIDDEN', 'production.message_forbidden', 'not a member of this production');
      await tx.repo(ProductionMessage).save({ editionId, episodeId: episodeId ?? null, authorId: actor.id, body });
    });
    return this.messages.find({ where: { editionId }, order: { createdAt: 'ASC' } });
  }

  // ---------------- quality review & release ----------------

  review(actor: AuthUser, episodeId: string, decision: ReviewDecision, feedback?: string, scheduledPublishAt?: string) {
    return this.uow.run(async (tx) => {
      const ep = await must(tx.repo(Episode).findOne({ where: { id: episodeId } }), 'episode');
      const to = assertCanReview(actor.id, ep, await this.context(tx, ep.editionId), decision, feedback ?? null);
      await this.move(tx, ep, to, actor.id, feedback ?? null);
      if (scheduledPublishAt) {
        ep.scheduledPublishAt = new Date(scheduledPublishAt);
        await tx.repo(Episode).save(ep);
      }
      if (ep.activeRevisionId) {
        await tx.repo(EpisodeRevision).update(ep.activeRevisionId, {
          status:
            decision === ReviewDecision.APPROVE
              ? RevisionStatus.APPROVED
              : decision === ReviewDecision.REQUEST_REVISION
                ? RevisionStatus.CHANGES_REQUESTED
                : RevisionStatus.REJECTED,
          reviewedById: actor.id,
          reviewedAt: new Date(),
          reviewDecision: decision,
          reviewFeedback: feedback ?? null,
        });
      }
      const payload = { episodeId, editionId: ep.editionId, reviewerId: actor.id };
      if (decision === ReviewDecision.APPROVE) tx.emit('EpisodeApproved', payload, actor.id);
      else if (decision === ReviewDecision.REQUEST_REVISION) tx.emit('EpisodeRevisionRequested', { ...payload, feedback: feedback! }, actor.id);
      else tx.emit('EpisodeRejected', { ...payload, feedback: feedback! }, actor.id);
      return ep;
    });
  }

  publish(actor: AuthUser, episodeId: string) {
    return this.uow.run(async (tx) => {
      const ep = await must(tx.repo(Episode).findOne({ where: { id: episodeId } }), 'episode');
      await this.release.releaseInTx(tx, ep, actor.id);
      return ep;
    });
  }

  /** Scheduler: approved episodes of published editions go live on their date. */
  async releaseDue() {
    const due = await this.episodes
      .createQueryBuilder('e')
      .where('e.status = :s', { s: EpisodeStatus.APPROVED })
      .andWhere('(e.scheduledPublishAt IS NULL OR e.scheduledPublishAt <= :now)', { now: new Date() })
      .getMany();
    let released = 0;
    for (const ep of due) {
      try {
        await this.uow.run((tx) => this.release.releaseInTx(tx, ep, null));
        released++;
      } catch {
        // edition not published yet (or suspended): stays approved
      }
    }
    return released;
  }

  reviewQueue(reviewerId?: string) {
    return this.episodes.find({
      where: { status: In([EpisodeStatus.READY_FOR_REVIEW]) },
      order: { updatedAt: 'ASC' },
    }).then(async (eps) => {
      if (!reviewerId) return eps;
      const editions = await this.episodes.manager.getRepository(Edition).find({ where: { id: In(eps.map((e) => e.editionId)) } });
      return eps.filter((e) => {
        const ed = editions.find((x) => x.id === e.editionId);
        return !ed?.qualityReviewerId || ed.qualityReviewerId === reviewerId;
      });
    });
  }
}
