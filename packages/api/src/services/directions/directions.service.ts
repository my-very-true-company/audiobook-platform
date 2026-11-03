import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import {
  AudioAssetKind,
  AudioAssetStatus,
  BookRequestStatus,
  DEFAULT_DIMENSIONS,
  DirectionStatus,
  EditionStatus,
  ModerationStatus,
  ProposalKind,
  aggregateVotes,
  assertCanCreateEdition,
  assertCanStartDirection,
  assertCanVote,
  assertValidFinalBrief,
  bookRequestMachine,
  communityBrief,
  directionMachine,
  invariant,
  isEditionLive,
  isVotingOpen,
  participation,
  proposalRankScore,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { CreativeDirection, DirectionVote, ReferenceSample } from './entities/direction.entities';
import { BookRequest } from '../requests/entities/request.entities';
import { Book } from '../books/entities/book.entity';
import { Edition } from '../editions/entities/edition.entities';
import { CreativeProposal } from '../proposals/entities/proposal.entities';
import { AudioAsset } from '../media/entities/media.entities';
import { UsersDirectory } from '../users/users-directory.service';
import { DimensionVoteDto, FinalizeDirectionDto, ReferenceSampleDto, StartDirectionDto } from './dto/directions.dto';

@Injectable()
export class DirectionsService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly directory: UsersDirectory,
    @InjectRepository(CreativeDirection) private readonly directions: Repository<CreativeDirection>,
    @InjectRepository(DirectionVote) private readonly votes: Repository<DirectionVote>,
    @InjectRepository(ReferenceSample) private readonly samples: Repository<ReferenceSample>,
    @InjectRepository(CreativeProposal) private readonly proposals: Repository<CreativeProposal>,
    @InjectRepository(AudioAsset) private readonly assets: Repository<AudioAsset>,
  ) {}

  /** Every request collects preferences from day one. */
  async ensureForRequest(tx: Tx, request: BookRequest): Promise<CreativeDirection> {
    const existing = await tx.repo(CreativeDirection).findOne({ where: { requestId: request.id } });
    if (existing) return existing;
    return tx.repo(CreativeDirection).save(
      tx.repo(CreativeDirection).create({
        requestId: request.id,
        bookId: request.bookId,
        status: DirectionStatus.COLLECTING,
        dimensions: DEFAULT_DIMENSIONS.map((d) => ({ ...d, options: [...d.options] })),
        voterCount: 0,
      }),
    );
  }

  /** Upserts one vote per dimension (changeable while voting is open). */
  async voteInTx(tx: Tx, actor: AuthUser, directionId: string, votes: DimensionVoteDto[]) {
    const direction = await must(tx.repo(CreativeDirection).findOne({ where: { id: directionId } }), 'direction');
    for (const v of votes) assertCanVote(direction, v.dimensionKey, v.optionKey);
    const repo = tx.repo(DirectionVote);
    for (const v of votes) {
      const existing = await repo.findOne({
        where: { directionId, userId: actor.id, dimensionKey: v.dimensionKey },
      });
      if (existing) {
        existing.optionKey = v.optionKey;
        await repo.save(existing);
      } else {
        await repo.save(repo.create({ directionId, userId: actor.id, ...v }));
      }
    }
    const voters = await repo
      .createQueryBuilder('v')
      .select('COUNT(DISTINCT v.userId)', 'n')
      .where('v.directionId = :directionId', { directionId })
      .getRawOne<{ n: string }>();
    direction.voterCount = Number(voters?.n ?? 0);
    await tx.repo(CreativeDirection).save(direction);
    return direction;
  }

  async vote(actor: AuthUser, directionId: string, votes: DimensionVoteDto[]) {
    await this.uow.run((tx) => this.voteInTx(tx, actor, directionId, votes));
    return this.results(directionId, actor.id);
  }

  async clearVote(actor: AuthUser, directionId: string, dimensionKey: string) {
    const direction = await must(this.directions.findOne({ where: { id: directionId } }), 'direction');
    assertCanVote(direction, dimensionKey, direction.dimensions.find((d) => d.key === dimensionKey)?.options[0]?.key ?? '');
    await this.votes.delete({ directionId, userId: actor.id, dimensionKey });
    return this.results(directionId, actor.id);
  }

  async byRequest(requestId: string) {
    return must(this.directions.findOne({ where: { requestId } }), 'direction');
  }

  /** Aggregated community preference + live community brief + the viewer's own answers. */
  async results(directionId: string, viewerId?: string | null) {
    const direction = await must(this.directions.findOne({ where: { id: directionId } }), 'direction');
    const counts = await this.votes
      .createQueryBuilder('v')
      .select('v.dimensionKey', 'dimensionKey')
      .addSelect('v.optionKey', 'optionKey')
      .addSelect('COUNT(*)', 'count')
      .where('v.directionId = :directionId', { directionId })
      .groupBy('v.dimensionKey')
      .addGroupBy('v.optionKey')
      .getRawMany<{ dimensionKey: string; optionKey: string; count: string }>();
    const results = aggregateVotes(
      direction.dimensions,
      counts.map((c) => ({ ...c, count: Number(c.count) })),
    );
    const mine = viewerId
      ? await this.votes.find({ where: { directionId, userId: viewerId } })
      : [];

    const topProposal = await this.topProposal(directionId);
    const [proposalCount, references] = await Promise.all([
      this.proposals.count({
        where: { directionId, kind: ProposalKind.COMMUNITY, moderationStatus: ModerationStatus.VISIBLE },
      }),
      this.samples.find({ where: { directionId }, order: { sortOrder: 'ASC' } }),
    ]);

    return {
      id: direction.id,
      requestId: direction.requestId,
      bookId: direction.bookId,
      status: direction.status,
      opensAt: direction.opensAt,
      closesAt: direction.closesAt,
      votingOpen: isVotingOpen(direction),
      voterCount: direction.voterCount,
      dimensions: results,
      communityBrief: communityBrief(results),
      topProposal,
      proposalCount,
      referenceSamples: references,
      finalBrief: direction.finalBrief,
      finalizedAt: direction.finalizedAt,
      publicNote: direction.publicNote,
      viewer: viewerId
        ? {
            votes: Object.fromEntries(mine.map((v) => [v.dimensionKey, v.optionKey])),
            participation: participation(direction.dimensions.length, mine.length),
          }
        : null,
    };
  }

  private async topProposal(directionId: string) {
    const candidates = await this.proposals.find({
      where: { directionId, kind: ProposalKind.COMMUNITY, moderationStatus: ModerationStatus.VISIBLE },
      order: { supportCount: 'DESC' },
      take: 10,
    });
    if (!candidates.length) return null;
    const best = [...candidates].sort(
      (a, b) => b.supportCount - a.supportCount || proposalRankScore(b.supportCount, b.opposeCount) - proposalRankScore(a.supportCount, a.opposeCount),
    )[0];
    const author = await this.directory.one(best.authorId);
    return { id: best.id, title: best.title, description: best.description, supportCount: best.supportCount, author };
  }

  // ---------------- editorial ----------------

  /** Promote a request to production candidate: formal direction phase with a deadline. */
  startDirection(actor: AuthUser, requestId: string, dto: StartDirectionDto) {
    return this.uow.run(async (tx) => {
      const request = await must(tx.repo(BookRequest).findOne({ where: { id: requestId } }), 'request');
      const book = await tx.repo(Book).findOneByOrFail({ id: request.bookId });
      assertCanStartDirection(
        request,
        book.rightsStatus,
        dto.overrideReason ? { reason: dto.overrideReason } : undefined,
      );
      request.status = BookRequestStatus.DIRECTION_ACTIVE;
      request.statusChangedAt = new Date();
      request.overrideReason = dto.overrideReason ?? null;
      await tx.repo(BookRequest).save(request);

      const direction = await this.ensureForRequest(tx, request);
      direction.status = directionMachine.assert(direction.status, DirectionStatus.ACTIVE);
      direction.opensAt = new Date();
      direction.closesAt = new Date(dto.closesAt);
      direction.publicNote = dto.publicNote ?? null;
      await tx.repo(CreativeDirection).save(direction);
      tx.emit(
        'CreativeDirectionOpened',
        { directionId: direction.id, requestId, bookId: book.id, closesAt: dto.closesAt },
        actor.id,
      );
      return direction;
    });
  }

  /**
   * Publishes the final creative brief (editorial; may differ from the votes)
   * and creates the Edition it will be produced as — the authorized way an
   * edition comes into existence.
   */
  finalize(actor: AuthUser, directionId: string, dto: FinalizeDirectionDto) {
    return this.uow.run(async (tx) => {
      const direction = await must(tx.repo(CreativeDirection).findOne({ where: { id: directionId } }), 'direction');
      const request = await tx.repo(BookRequest).findOneByOrFail({ id: direction.requestId });
      const book = await tx.repo(Book).findOneByOrFail({ id: direction.bookId });

      const brief = {
        summary: dto.summary,
        items: dto.items,
        selectedProposalId: dto.selectedProposalId ?? null,
      };
      assertValidFinalBrief(brief, direction.dimensions);
      direction.status = directionMachine.assert(direction.status, DirectionStatus.FINALIZED);

      const liveEditions = await tx.repo(Edition).find({
        where: { bookId: book.id, status: Not(In([EditionStatus.CANCELLED, EditionStatus.ARCHIVED])) },
      });
      assertCanCreateEdition({
        rightsStatus: book.rightsStatus,
        interpretationLabel: dto.editionTitle,
        liveEditionLabels: liveEditions.map((e) => e.title),
        requestHasLiveEdition: liveEditions.some((e) => e.requestId === request.id && isEditionLive(e.status)),
      });
      bookRequestMachine.assert(request.status, BookRequestStatus.NARRATOR_SELECTION); // must be able to proceed

      direction.finalBrief = brief;
      direction.finalizedAt = new Date();
      direction.finalizedById = actor.id;
      if (dto.publicNote !== undefined) direction.publicNote = dto.publicNote;
      await tx.repo(CreativeDirection).save(direction);

      if (dto.includedProposalIds?.length || dto.selectedProposalId) {
        const ids = [...new Set([...(dto.includedProposalIds ?? []), ...(dto.selectedProposalId ? [dto.selectedProposalId] : [])])];
        await tx.repo(CreativeProposal).update({ id: In(ids), directionId }, { includedInBrief: true });
      }

      const edition = await tx.repo(Edition).save(
        tx.repo(Edition).create({
          bookId: book.id,
          requestId: request.id,
          directionId: direction.id,
          title: dto.editionTitle,
          summary: dto.editionSummary ?? dto.summary,
          tags: dto.editionTags ?? dto.items.slice(0, 3).map((i) => i.value),
          status: EditionStatus.DRAFT,
          creativeBrief: brief,
          briefVoterCount: direction.voterCount,
          createdById: actor.id,
        }),
      );
      request.editionId = edition.id;
      await tx.repo(BookRequest).save(request);

      tx.emit('CreativeDirectionFinalized', { directionId, requestId: request.id, bookId: book.id, editionId: edition.id }, actor.id);
      tx.emit('EditionCreated', { editionId: edition.id, bookId: book.id, requestId: request.id }, actor.id);
      return { direction, edition };
    });
  }

  async updateDimensions(directionId: string, dimensions: CreativeDirection['dimensions']) {
    const direction = await must(this.directions.findOne({ where: { id: directionId } }), 'direction');
    const voted = await this.votes.count({ where: { directionId } });
    if (voted > 0) {
      // options that already have votes may not disappear
      const used = await this.votes.find({ where: { directionId }, select: { dimensionKey: true, optionKey: true } });
      for (const u of used) {
        const kept = dimensions.find((d) => d.key === u.dimensionKey)?.options.some((o) => o.key === u.optionKey);
        invariant(kept, 'direction.option_has_votes', `option ${u.dimensionKey}/${u.optionKey} already has votes`);
      }
    }
    direction.dimensions = dimensions;
    return this.directions.save(direction);
  }

  async addReferenceSample(directionId: string, dto: ReferenceSampleDto) {
    await must(this.directions.findOne({ where: { id: directionId } }), 'direction');
    let durationSec = dto.durationSec ?? 0;
    if (dto.assetId) {
      const asset = await must(this.assets.findOne({ where: { id: dto.assetId } }), 'asset');
      invariant(
        asset.kind === AudioAssetKind.REFERENCE_SAMPLE,
        'direction.sample_invalid',
        'upload a reference sample first',
      );
      invariant(
        asset.status === AudioAssetStatus.READY,
        'direction.sample_processing',
        'the reference sample is still processing',
      );
      if (!durationSec) durationSec = asset.durationSec;
    }
    return this.samples.save(
      this.samples.create({
        directionId,
        title: dto.title,
        description: dto.description ?? null,
        assetId: dto.assetId ?? null,
        durationSec,
      }),
    );
  }

  adminList(status?: DirectionStatus) {
    return this.directions.find({
      where: status ? { status } : {},
      order: { updatedAt: 'DESC' },
      take: 100,
    });
  }
}
