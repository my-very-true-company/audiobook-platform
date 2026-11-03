import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  AudioAssetKind,
  AudioAssetStatus,
  DirectionStatus,
  ModerationStatus,
  NarratorCallStatus,
  ProposalKind,
  ProposalVoteValue,
  assertCanVoteOnProposal,
  assertValidProposal,
  invariant,
  isVotingOpen,
  proposalRankScore,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { CreativeProposal, ProposalVote } from './entities/proposal.entities';
import { CreativeDirection } from '../directions/entities/direction.entities';
import { NarratorApplication, NarratorCall } from '../casting/entities/casting.entities';
import { AudioAsset } from '../media/entities/media.entities';
import { UsersDirectory } from '../users/users-directory.service';
import { CreateProposalDto } from './dto/proposals.dto';

/** First sentence-ish of the description when no title was given. */
const autoTitle = (description: string) => {
  const clean = description.replace(/[«»"]/g, '').trim();
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean;
};

@Injectable()
export class ProposalsService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly directory: UsersDirectory,
    @InjectRepository(CreativeProposal) private readonly proposals: Repository<CreativeProposal>,
    @InjectRepository(ProposalVote) private readonly votes: Repository<ProposalVote>,
  ) {}

  async createInTx(tx: Tx, actor: AuthUser, directionId: string, dto: CreateProposalDto, kind: ProposalKind) {
    const direction = await must(tx.repo(CreativeDirection).findOne({ where: { id: directionId } }), 'direction');
    if (kind === ProposalKind.COMMUNITY) {
      invariant(isVotingOpen(direction), 'proposal.direction_closed', 'proposals are closed for this book');
    }
    const title = dto.title?.trim() || autoTitle(dto.description);
    assertValidProposal({ title, description: dto.description, tags: dto.tags ?? [] });
    if (dto.sampleAssetId) {
      const asset = await must(tx.repo(AudioAsset).findOne({ where: { id: dto.sampleAssetId } }), 'asset');
      const okKind =
        kind === ProposalKind.NARRATOR
          ? [AudioAssetKind.PROPOSAL_SAMPLE, AudioAssetKind.AUDITION].includes(asset.kind)
          : asset.kind === AudioAssetKind.PROPOSAL_SAMPLE;
      invariant(
        asset.ownerId === actor.id && okKind,
        'proposal.sample_invalid',
        'the sample must be your own uploaded audio',
      );
      invariant(
        asset.status === AudioAssetStatus.READY,
        'proposal.sample_processing',
        'your sample is still processing',
      );
    }
    const proposal = await tx.repo(CreativeProposal).save(
      tx.repo(CreativeProposal).create({
        directionId,
        requestId: direction.requestId,
        bookId: direction.bookId,
        authorId: actor.id,
        kind,
        title,
        description: dto.description.trim(),
        approach: dto.approach ?? {},
        optionChoices: dto.optionChoices ?? {},
        tags: dto.tags ?? [],
        sampleAssetId: dto.sampleAssetId ?? null,
      }),
    );
    tx.emit('CreativeProposalSubmitted', { proposalId: proposal.id, directionId, authorId: actor.id }, actor.id);
    return proposal;
  }

  async create(actor: AuthUser, directionId: string, dto: CreateProposalDto) {
    const p = await this.uow.run((tx) => this.createInTx(tx, actor, directionId, dto, ProposalKind.COMMUNITY));
    return this.get(p.id, actor.id);
  }

  /** Whether the owning process still accepts votes. */
  private async processOpen(tx: Tx, p: CreativeProposal): Promise<boolean> {
    if (p.kind === ProposalKind.COMMUNITY) {
      const d = await tx.repo(CreativeDirection).findOneByOrFail({ id: p.directionId });
      return isVotingOpen(d);
    }
    const app = await tx.repo(NarratorApplication).findOne({ where: { proposalId: p.id } });
    if (!app) return false;
    const call = await tx.repo(NarratorCall).findOneByOrFail({ id: app.callId });
    return call.status === NarratorCallStatus.OPEN;
  }

  async vote(actor: AuthUser, proposalId: string, value: ProposalVoteValue) {
    await this.uow.run(async (tx) => {
      const p = await must(tx.repo(CreativeProposal).findOne({ where: { id: proposalId } }), 'proposal');
      assertCanVoteOnProposal(p, actor.id, await this.processOpen(tx, p));
      const repo = tx.repo(ProposalVote);
      const existing = await repo.findOne({ where: { proposalId, userId: actor.id } });
      if (existing) {
        existing.value = value;
        await repo.save(existing);
      } else {
        await repo.save(repo.create({ proposalId, userId: actor.id, value }));
      }
      await this.recount(tx, p);
    });
    return this.get(proposalId, actor.id);
  }

  async unvote(actor: AuthUser, proposalId: string) {
    await this.uow.run(async (tx) => {
      const p = await must(tx.repo(CreativeProposal).findOne({ where: { id: proposalId } }), 'proposal');
      invariant(await this.processOpen(tx, p), 'proposal.process_closed', 'voting on proposals is closed');
      await tx.repo(ProposalVote).delete({ proposalId, userId: actor.id });
      await this.recount(tx, p);
    });
    return this.get(proposalId, actor.id);
  }

  private async recount(tx: Tx, p: CreativeProposal) {
    const repo = tx.repo(ProposalVote);
    p.supportCount = await repo.count({ where: { proposalId: p.id, value: ProposalVoteValue.SUPPORT } });
    p.opposeCount = await repo.count({ where: { proposalId: p.id, value: ProposalVoteValue.OPPOSE } });
    await tx.repo(CreativeProposal).save(p);
  }

  async list(directionId: string, viewerId: string | null, sort: 'top' | 'new' = 'top', limit = 20) {
    const rows = await this.proposals.find({
      where: { directionId, kind: ProposalKind.COMMUNITY, moderationStatus: ModerationStatus.VISIBLE },
      order: sort === 'new' ? { createdAt: 'DESC' } : { supportCount: 'DESC' },
      take: sort === 'top' ? Math.max(limit, 50) : limit,
    });
    const ranked =
      sort === 'top'
        ? rows
            // "most supported" = most support; the Wilson score only breaks ties
            .sort((a, b) => b.supportCount - a.supportCount || proposalRankScore(b.supportCount, b.opposeCount) - proposalRankScore(a.supportCount, a.opposeCount))
            .slice(0, limit)
        : rows;
    const total = await this.proposals.count({
      where: { directionId, kind: ProposalKind.COMMUNITY, moderationStatus: ModerationStatus.VISIBLE },
    });
    return { items: await this.present(ranked, viewerId), total };
  }

  async present(rows: CreativeProposal[], viewerId: string | null) {
    const users = await this.directory.map(rows.map((r) => r.authorId));
    const mine = viewerId && rows.length
      ? await this.votes.find({ where: { userId: viewerId, proposalId: In(rows.map((r) => r.id)) } })
      : [];
    return rows.map((p) => ({
      id: p.id,
      directionId: p.directionId,
      bookId: p.bookId,
      kind: p.kind,
      title: p.title,
      description: p.description,
      approach: p.approach,
      optionChoices: p.optionChoices,
      tags: p.tags,
      sampleAssetId: p.sampleAssetId,
      supportCount: p.supportCount,
      opposeCount: p.opposeCount,
      commentCount: p.commentCount,
      includedInBrief: p.includedInBrief,
      createdAt: p.createdAt,
      author: users.get(p.authorId) ?? null,
      viewerVote: mine.find((v) => v.proposalId === p.id)?.value ?? null,
      isMine: viewerId === p.authorId,
    }));
  }

  async get(id: string, viewerId: string | null) {
    const p = await must(this.proposals.findOne({ where: { id } }), 'proposal');
    if (p.moderationStatus !== ModerationStatus.VISIBLE && p.authorId !== viewerId) {
      return must(Promise.resolve(null), 'proposal');
    }
    return (await this.present([p], viewerId))[0];
  }

  /** proposals of a book across its direction processes (book page tab) */
  async listByBook(bookId: string, viewerId: string | null, limit = 10) {
    const rows = await this.proposals.find({
      where: { bookId, kind: ProposalKind.COMMUNITY, moderationStatus: ModerationStatus.VISIBLE },
      order: { supportCount: 'DESC' },
      take: limit,
    });
    const total = await this.proposals.count({
      where: { bookId, kind: ProposalKind.COMMUNITY, moderationStatus: ModerationStatus.VISIBLE },
    });
    return { items: await this.present(rows, viewerId), total };
  }

  directionIsCollecting(status: DirectionStatus) {
    return status === DirectionStatus.COLLECTING || status === DirectionStatus.ACTIVE;
  }
}
