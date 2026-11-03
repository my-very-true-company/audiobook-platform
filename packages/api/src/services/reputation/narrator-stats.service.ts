import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import {
  ApplicationStatus,
  EditionNarratorStatus,
  EditionStatus,
  EpisodeStatus,
  ModerationStatus,
  PublicationStatus,
  ReputationSignals,
  computeReputation,
  deliveryReliability,
} from '@nava/domain';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { Rating } from '../engagement/entities/engagement.entities';
import { Episode, EpisodeRevision } from '../production/entities/production.entities';
import { EditorialEvaluation, NarratorApplication } from '../casting/entities/casting.entities';
import { CreativeProposal } from '../proposals/entities/proposal.entities';
import { ReputationSnapshot } from './entities/reputation-snapshot.entity';

export interface NarratorStats {
  completedEditions: number;
  publishedEditions: number;
  activeProductions: number;
  ratingAverage: number;
  ratingCount: number;
  totalListeners: number;
  applications: number;
  selections: number;
  reputation: number;
  satisfactionPercent: number;
}

/**
 * Aggregates narrator activity. Every number is derived from source records
 * (editions, ratings, applications…), never from counters a user can push.
 */
@Injectable()
export class NarratorStatsService {
  constructor(
    @InjectRepository(EditionNarrator) private readonly members: Repository<EditionNarrator>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(Rating) private readonly ratings: Repository<Rating>,
    @InjectRepository(Episode) private readonly episodes: Repository<Episode>,
    @InjectRepository(EpisodeRevision) private readonly revisions: Repository<EpisodeRevision>,
    @InjectRepository(NarratorApplication) private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(EditorialEvaluation) private readonly evaluations: Repository<EditorialEvaluation>,
    @InjectRepository(CreativeProposal) private readonly proposals: Repository<CreativeProposal>,
    @InjectRepository(ReputationSnapshot) private readonly snapshots: Repository<ReputationSnapshot>,
  ) {}

  /** Editions the narrator is (actively) credited on. */
  async editionsOf(narratorId: string) {
    const rows = await this.members.find({ where: { userId: narratorId, status: EditionNarratorStatus.ACTIVE } });
    if (!rows.length) return [];
    return this.editions.find({ where: { id: In(rows.map((r) => r.editionId)) } });
  }

  async signals(narratorId: string): Promise<ReputationSignals> {
    const eds = await this.editionsOf(narratorId);
    const edIds = eds.map((e) => e.id);
    const [ratings, publishedEpisodes, revisions, apps] = await Promise.all([
      edIds.length
        ? this.ratings.find({ where: { editionId: In(edIds), moderationStatus: ModerationStatus.VISIBLE }, select: { score: true } })
        : Promise.resolve([] as Rating[]),
      edIds.length ? this.episodes.count({ where: { editionId: In(edIds), status: EpisodeStatus.PUBLISHED } }) : Promise.resolve(0),
      this.revisions.find({ where: { uploadedById: narratorId, revisionNumber: 1 }, select: { episodeId: true, submittedAt: true } }),
      this.applications.find({ where: { narratorId, status: Not(ApplicationStatus.WITHDRAWN) } }),
    ]);
    const dueDates = revisions.length
      ? await this.episodes.find({ where: { id: In(revisions.map((r) => r.episodeId)) }, select: { id: true, dueDate: true } })
      : [];
    const evals = apps.length
      ? await this.evaluations.find({ where: { applicationId: In(apps.map((a) => a.id)) }, select: { overall: true } })
      : [];
    const proposals = await this.proposals.find({ where: { authorId: narratorId }, select: { supportCount: true } });
    const avg = ratings.length ? ratings.reduce((a, r) => a + r.score, 0) / ratings.length : 0;

    return {
      completedEditions: eds.filter((e) => e.status === EditionStatus.COMPLETED).length,
      publishedEpisodes,
      ratingAverage: avg,
      ratingCount: ratings.length,
      satisfiedRatings: ratings.filter((r) => r.score >= 4).length,
      deliveryReliability: deliveryReliability(
        revisions.map((r) => ({ submittedAt: r.submittedAt, dueDate: dueDates.find((d) => d.id === r.episodeId)?.dueDate ?? null })),
      ),
      applications: apps.length,
      selections: apps.filter((a) => a.status === ApplicationStatus.SELECTED).length,
      editorialAverage: evals.length ? evals.reduce((a, e) => a + e.overall, 0) / evals.length : null,
      communitySupportReceived:
        apps.reduce((a, x) => a + x.supportCount, 0) + proposals.reduce((a, p) => a + p.supportCount, 0),
    };
  }

  /** Recomputes and stores a reputation snapshot (audit trail of inputs). */
  async recompute(narratorId: string) {
    const signals = await this.signals(narratorId);
    const result = computeReputation(signals);
    return this.snapshots.save(this.snapshots.create({ narratorId, score: result.score, signals, result }));
  }

  async latest(narratorIds: string[]): Promise<Map<string, ReputationSnapshot>> {
    if (!narratorIds.length) return new Map();
    const rows = await this.snapshots.find({ where: { narratorId: In(narratorIds) }, order: { createdAt: 'DESC' } });
    const map = new Map<string, ReputationSnapshot>();
    for (const r of rows) if (!map.has(r.narratorId)) map.set(r.narratorId, r);
    return map;
  }

  /** Compact stats for many narrators at once (audition cards, profiles). */
  async many(narratorIds: string[]): Promise<Map<string, NarratorStats>> {
    const ids = [...new Set(narratorIds)];
    const result = new Map<string, NarratorStats>();
    if (!ids.length) return result;
    const [members, apps, snaps] = await Promise.all([
      this.members.find({ where: { userId: In(ids), status: EditionNarratorStatus.ACTIVE } }),
      this.applications.find({ where: { narratorId: In(ids), status: Not(ApplicationStatus.WITHDRAWN) }, select: { narratorId: true, status: true } }),
      this.latest(ids),
    ]);
    const eds = members.length ? await this.editions.find({ where: { id: In([...new Set(members.map((m) => m.editionId))]) } }) : [];
    for (const id of ids) {
      const mine = eds.filter((e) => members.some((m) => m.userId === id && m.editionId === e.id));
      const rated = mine.filter((e) => e.ratingCount > 0);
      const count = rated.reduce((a, e) => a + e.ratingCount, 0);
      const snap = snaps.get(id);
      result.set(id, {
        completedEditions: mine.filter((e) => e.status === EditionStatus.COMPLETED).length,
        publishedEditions: mine.filter((e) => e.publicationStatus === PublicationStatus.PUBLISHED).length,
        activeProductions: mine.filter((e) => [EditionStatus.READY_FOR_PRODUCTION, EditionStatus.IN_PRODUCTION, EditionStatus.UNDER_REVIEW].includes(e.status)).length,
        ratingAverage: count ? Math.round((rated.reduce((a, e) => a + e.ratingAverage * e.ratingCount, 0) / count) * 10) / 10 : 0,
        ratingCount: count,
        totalListeners: mine.reduce((a, e) => a + e.listenerCount, 0),
        applications: apps.filter((a) => a.narratorId === id).length,
        selections: apps.filter((a) => a.narratorId === id && a.status === ApplicationStatus.SELECTED).length,
        reputation: snap?.score ?? 50,
        satisfactionPercent: snap?.result.satisfactionPercent ?? 0,
      });
    }
    return result;
  }
}
