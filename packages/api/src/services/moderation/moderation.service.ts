import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityTarget, ObjectLiteral, Repository } from 'typeorm';
import {
  DomainError,
  ModeratedTarget,
  ModerationStatus,
  assertModerationReason,
  moderationMachine,
  shouldAutoReview,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { ContentReport, ModerationAction, ReportStatus } from './entities/moderation.entities';
import { Book } from '../books/entities/book.entity';
import { CreativeProposal } from '../proposals/entities/proposal.entities';
import { NarratorApplication } from '../casting/entities/casting.entities';
import { Comment, Rating } from '../engagement/entities/engagement.entities';
import { Episode } from '../production/entities/production.entities';
import { AudioAsset } from '../media/entities/media.entities';
import { User } from '../users/entities/user.entity';
import { EngagementService } from '../engagement/engagement.service';

const ENTITY: Record<ModeratedTarget, EntityTarget<ObjectLiteral & { moderationStatus: ModerationStatus }>> = {
  [ModeratedTarget.BOOK]: Book,
  [ModeratedTarget.CREATIVE_PROPOSAL]: CreativeProposal,
  [ModeratedTarget.NARRATOR_APPLICATION]: NarratorApplication,
  [ModeratedTarget.COMMENT]: Comment,
  [ModeratedTarget.EPISODE]: Episode,
  [ModeratedTarget.AUDIO_ASSET]: AudioAsset,
  [ModeratedTarget.USER]: User,
  [ModeratedTarget.RATING]: Rating,
};

/** Moderation is a capability of every content type; nothing is hard-deleted. */
@Injectable()
export class ModerationService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly engagement: EngagementService,
    @InjectRepository(ModerationAction) private readonly actions: Repository<ModerationAction>,
    @InjectRepository(ContentReport) private readonly reports: Repository<ContentReport>,
  ) {}

  private async apply(tx: Tx, target: ModeratedTarget, targetId: string, to: ModerationStatus, reason: string | null, actorId: string | null) {
    const repo = tx.repo(ENTITY[target]);
    const row = await must(repo.findOne({ where: { id: targetId } as never }), target);
    const from = row.moderationStatus;
    if (from === to) return row;
    moderationMachine.assert(from, to);
    assertModerationReason(to, reason);
    await repo.update(targetId, { moderationStatus: to } as never);
    await tx.repo(ModerationAction).save({ target, targetId, fromStatus: from, toStatus: to, reason, actorId });
    tx.emit('ContentModerated', { target, targetId, from, to }, actorId);
    if (target === ModeratedTarget.RATING) {
      await this.engagement.refreshEditionRating(tx, (row as unknown as Rating).editionId);
    }
    return { ...row, moderationStatus: to };
  }

  moderate(actor: AuthUser, target: ModeratedTarget, targetId: string, to: ModerationStatus, reason?: string) {
    return this.uow.run((tx) => this.apply(tx, target, targetId, to, reason ?? null, actor.id));
  }

  /** Users report content; enough distinct reports send it to review automatically. */
  async report(actor: AuthUser, target: ModeratedTarget, targetId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const repo = tx.repo(ENTITY[target]);
      const row = await must(repo.findOne({ where: { id: targetId } as never }), target);
      if ((row as { authorId?: string }).authorId === actor.id) {
        throw new DomainError('INVARIANT', 'report.own_content', 'you cannot report your own content');
      }
      const exists = await tx.repo(ContentReport).exist({ where: { target, targetId, reporterId: actor.id } });
      if (!exists) await tx.repo(ContentReport).save({ target, targetId, reporterId: actor.id, reason });
      const open = await tx.repo(ContentReport).count({ where: { target, targetId, status: ReportStatus.OPEN } });
      if (shouldAutoReview(row.moderationStatus, open)) {
        await this.apply(tx, target, targetId, ModerationStatus.UNDER_REVIEW, `auto: ${open} reports`, null);
      }
      return { reported: true };
    });
  }

  queue() {
    return this.reports.find({ where: { status: ReportStatus.OPEN }, order: { createdAt: 'ASC' }, take: 200 });
  }

  async resolveReports(actor: AuthUser, target: ModeratedTarget, targetId: string, dismissed: boolean) {
    await this.reports.update(
      { target, targetId, status: ReportStatus.OPEN },
      { status: dismissed ? ReportStatus.DISMISSED : ReportStatus.RESOLVED, resolvedById: actor.id, resolvedAt: new Date() },
    );
    return { ok: true };
  }

  history(target: ModeratedTarget, targetId: string) {
    return this.actions.find({ where: { target, targetId }, order: { createdAt: 'DESC' } });
  }

  recent() {
    return this.actions.find({ order: { createdAt: 'DESC' }, take: 200 });
  }
}
