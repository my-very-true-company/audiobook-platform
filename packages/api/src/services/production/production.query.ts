import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Not, Repository } from 'typeorm';
import {
  AgreementStatus,
  ApplicationStatus,
  BPS_TOTAL,
  DomainError,
  EditionNarratorStatus,
  EditionStatus,
  EpisodeStatus,
  LedgerAccountType,
  LedgerEntryType,
  Permission,
  PRODUCTION_MASTER_REQUIREMENTS,
  ProcessingJobStatus,
  daysLeft,
  hasPermission,
  productionProgress,
} from '@nava/domain';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { Episode, EpisodeRevision, ProductionMessage } from './entities/production.entities';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { RevenueAgreement, LedgerEntry } from '../finance/entities/finance.entities';
import { NarratorApplication, NarratorCall } from '../casting/entities/casting.entities';
import { ListeningDay } from '../engagement/entities/engagement.entities';
import { ProcessingJob, UploadSession, UploadSessionStatus, UploadPurpose } from '../media/entities/media.entities';
import { EditionsQuery } from '../editions/editions.query';
import { CastingQuery } from '../casting/casting.query';
import { NarratorStatsService } from '../reputation/narrator-stats.service';
import { UsersDirectory } from '../users/users-directory.service';

const PRODUCING: EditionStatus[] = [
  EditionStatus.READY_FOR_PRODUCTION,
  EditionStatus.IN_PRODUCTION,
  EditionStatus.UNDER_REVIEW,
];

const monthStart = (d: Date, offset = 0) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));

/** Creator workspace read models ("حالت گوینده"). */
@Injectable()
export class ProductionQuery {
  constructor(
    private readonly editionsQuery: EditionsQuery,
    private readonly castingQuery: CastingQuery,
    private readonly stats: NarratorStatsService,
    private readonly directory: UsersDirectory,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(EditionNarrator) private readonly members: Repository<EditionNarrator>,
    @InjectRepository(Episode) private readonly episodes: Repository<Episode>,
    @InjectRepository(EpisodeRevision) private readonly revisions: Repository<EpisodeRevision>,
    @InjectRepository(ProductionMessage) private readonly messages: Repository<ProductionMessage>,
    @InjectRepository(RevenueAgreement) private readonly agreements: Repository<RevenueAgreement>,
    @InjectRepository(LedgerEntry) private readonly ledger: Repository<LedgerEntry>,
    @InjectRepository(NarratorApplication) private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(NarratorCall) private readonly calls: Repository<NarratorCall>,
    @InjectRepository(ListeningDay) private readonly days: Repository<ListeningDay>,
    @InjectRepository(ProcessingJob) private readonly jobs: Repository<ProcessingJob>,
    @InjectRepository(UploadSession) private readonly uploads: Repository<UploadSession>,
  ) {}

  private async assertMember(actor: AuthUser, editionId: string) {
    const member = await this.members.exist({ where: { editionId, userId: actor.id, status: EditionNarratorStatus.ACTIVE } });
    if (!member && !hasPermission(actor, Permission.EPISODE_REVIEW) && !hasPermission(actor, Permission.EDITION_MANAGE)) {
      throw new DomainError('FORBIDDEN', 'production.not_member', 'you are not part of this production');
    }
  }

  private async contract(editionId: string, narratorId: string) {
    const agreement =
      (await this.agreements.findOne({ where: { editionId, status: AgreementStatus.ACTIVE } })) ??
      (await this.agreements.findOne({ where: { editionId }, order: { version: 'DESC' } }));
    if (!agreement) return null;
    const split = agreement.terms.narratorSplits.find((s) => s.narratorId === narratorId);
    const coNarrators = await this.directory.map(agreement.terms.narratorSplits.map((s) => s.narratorId).filter((id) => id !== narratorId));
    return {
      agreementId: agreement.id,
      version: agreement.version,
      status: agreement.status,
      signedAt: agreement.signedAt,
      narratorPoolBps: agreement.terms.narratorPoolBps,
      platformBps: agreement.terms.platformBps,
      rightsHolderBps: agreement.terms.rightsHolderBps,
      myShareOfPoolBps: split?.weightBps ?? 0,
      /** my share of each sale, in bps of the distributable amount */
      myEffectiveBps: split ? Math.round((agreement.terms.narratorPoolBps * split.weightBps) / BPS_TOTAL) : 0,
      sharedWith: [...coNarrators.values()],
    };
  }

  /** Episodes with their internal production state (team-only view). */
  private async teamEpisodes(editionId: string) {
    const eps = await this.episodes.find({ where: { editionId }, order: { number: 'ASC' } });
    const revs = await this.revisions.find({
      where: { id: In(eps.map((e) => e.activeRevisionId).filter((x): x is string => !!x)) },
    });
    const queued = await this.jobs.find({
      where: { assetId: In(revs.map((r) => r.originalAssetId).filter((x): x is string => !!x)), status: In([ProcessingJobStatus.QUEUED, ProcessingJobStatus.RUNNING]) },
    });
    return eps.map((e) => {
      const rev = revs.find((r) => r.id === e.activeRevisionId) ?? null;
      const job = rev ? queued.find((j) => j.assetId === rev.originalAssetId) : null;
      return {
        id: e.id,
        number: e.number,
        title: e.title,
        sourceLabel: e.sourceLabel,
        status: e.status,
        live: e.publishedRevisionId !== null,
        dueDate: e.dueDate,
        scheduledPublishAt: e.scheduledPublishAt,
        publishedAt: e.publishedAt,
        durationSec: e.durationSec,
        listenerCount: e.listenerCount,
        assignedNarratorIds: e.assignedNarratorIds,
        markers: e.markers,
        revision: rev
          ? {
              id: rev.id,
              number: rev.revisionNumber,
              status: rev.status,
              report: rev.processingReport,
              reviewFeedback: rev.reviewFeedback,
              reviewDecision: rev.reviewDecision,
              submittedAt: rev.submittedAt,
              narratorIds: rev.narratorIds,
            }
          : null,
        processing: job ? { status: job.status, queuedAt: job.createdAt, startedAt: job.startedAt } : null,
      };
    });
  }

  /** "داشبورد تولید پروژه" */
  async dashboard(actor: AuthUser, editionId: string) {
    await this.assertMember(actor, editionId);
    const edition = await must(this.editions.findOne({ where: { id: editionId } }), 'edition');
    const card = await this.editionsQuery.card(editionId);
    const episodes = await this.teamEpisodes(editionId);
    const reviewer = edition.qualityReviewerId ? await this.directory.one(edition.qualityReviewerId) : null;
    const messages = await this.messages.find({ where: { editionId }, order: { createdAt: 'DESC' }, take: 30 });
    const authors = await this.directory.map(messages.map((m) => m.authorId));
    return {
      edition: { ...card, creativeBrief: edition.creativeBrief, estimatedDurationSec: edition.estimatedDurationSec },
      progress: productionProgress(episodes.map((e) => ({ status: e.status, publishedRevisionId: e.live ? 'live' : null, dueDate: e.dueDate }))),
      contract: await this.contract(editionId, actor.id),
      deadline: edition.productionDeadline,
      reviewer,
      releaseSchedule: edition.releaseSchedule,
      episodes,
      messages: messages.map((m) => ({ ...m, author: authors.get(m.authorId) ?? null })),
    };
  }

  /** "بارگذاری فصل" context: requirements, resumable session, processing report. */
  async uploadContext(actor: AuthUser, episodeId: string) {
    const ep = await must(this.episodes.findOne({ where: { id: episodeId } }), 'episode');
    await this.assertMember(actor, ep.editionId);
    const edition = await this.editionsQuery.card(ep.editionId);
    const [team] = (await this.teamEpisodes(ep.editionId)).filter((e) => e.id === episodeId);
    const openSession = await this.uploads.findOne({
      where: { ownerId: actor.id, contextId: episodeId, purpose: UploadPurpose.EPISODE, status: UploadSessionStatus.OPEN },
      order: { createdAt: 'DESC' },
    });
    const uploadable = (await this.teamEpisodes(ep.editionId)).filter((e) =>
      [EpisodeStatus.NOT_STARTED, EpisodeStatus.REVISION_REQUIRED, EpisodeStatus.REJECTED, EpisodeStatus.PROCESSING_FAILED, EpisodeStatus.PROCESSED].includes(e.status),
    );
    return {
      episode: team,
      edition,
      requirements: PRODUCTION_MASTER_REQUIREMENTS,
      resumableUpload: openSession
        ? { id: openSession.id, filename: openSession.filename, receivedBytes: openSession.receivedBytes, totalBytes: openSession.totalBytes }
        : null,
      coNarrators: edition.narrators.filter((n) => n.id !== actor.id),
      otherEpisodes: uploadable.map((e) => ({ id: e.id, number: e.number, title: e.title, status: e.status, dueDate: e.dueDate })),
    };
  }

  /** "داشبورد گوینده — نمای کلی" */
  async overview(actor: AuthUser) {
    const memberships = await this.members.find({ where: { userId: actor.id, status: EditionNarratorStatus.ACTIVE } });
    const editions = memberships.length ? await this.editions.find({ where: { id: In(memberships.map((m) => m.editionId)) } }) : [];
    const producing = editions.filter((e) => PRODUCING.includes(e.status));
    const productionCards = await this.editionsQuery.cards(producing);
    const nextDue = producing.length
      ? await this.episodes.find({
          where: { editionId: In(producing.map((e) => e.id)), status: In([EpisodeStatus.NOT_STARTED, EpisodeStatus.REVISION_REQUIRED]) },
          order: { dueDate: 'ASC' },
        })
      : [];

    const apps = await this.applications.find({ where: { narratorId: actor.id, status: Not(ApplicationStatus.WITHDRAWN) }, order: { createdAt: 'DESC' }, take: 10 });
    const appCalls = apps.length ? await this.calls.find({ where: { id: In(apps.map((a) => a.callId)) } }) : [];
    const appEditions = apps.length ? await this.editionsQuery.cards(await this.editions.find({ where: { id: In(apps.map((a) => a.editionId)) } })) : [];
    const ranks = await Promise.all(
      apps.map(async (a) =>
        a.status === ApplicationStatus.UNDER_REVIEW || a.status === ApplicationStatus.SHORTLISTED
          ? (await this.applications.count({ where: { callId: a.callId, supportCount: MoreThanOrEqual(a.supportCount + 1), status: In([ApplicationStatus.UNDER_REVIEW, ApplicationStatus.SHORTLISTED]) } })) + 1
          : null,
      ),
    );

    // revenue & listeners per month — reconstructed from the ledger / listening days
    const now = new Date();
    const since = monthStart(now, -5);
    const entries = await this.ledger.find({
      where: { accountType: LedgerAccountType.NARRATOR, accountId: actor.id, createdAt: MoreThanOrEqual(since) },
    });
    const months = Array.from({ length: 6 }, (_, i) => monthStart(now, i - 5));
    const revenueByMonth = months.map((m, i) => {
      const end = i < 5 ? months[i + 1] : monthStart(now, 1);
      return {
        month: m.toISOString().slice(0, 7),
        amount: entries.filter((e) => e.createdAt >= m && e.createdAt < end && e.entryType !== LedgerEntryType.PAYOUT).reduce((a, e) => a + e.amount, 0),
      };
    });
    const editionIds = editions.map((e) => e.id);
    const listenersIn = async (from: Date, to: Date) =>
      editionIds.length
        ? Number(
            (
              await this.days
                .createQueryBuilder('d')
                .select('COUNT(DISTINCT d.userId)', 'n')
                .where('d.editionId IN (:...ids)', { ids: editionIds })
                .andWhere('d.day >= :from AND d.day < :to', { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) })
                .getRawOne<{ n: string }>()
            )?.n ?? 0,
          )
        : 0;
    const thisMonthListeners = await listenersIn(monthStart(now), monthStart(now, 1));
    const lastMonthListeners = await listenersIn(monthStart(now, -1), monthStart(now));
    const stats = (await this.stats.many([actor.id])).get(actor.id)!;
    const agreement = producing.length ? await this.contract(producing[0].id, actor.id) : null;
    const growth = (a: number, b: number) => (b === 0 ? null : Math.round(((a - b) / b) * 100));

    return {
      displayName: actor.displayName,
      counts: {
        activeProductions: producing.length,
        competingApplications: apps.filter((a) => [ApplicationStatus.UNDER_REVIEW, ApplicationStatus.SHORTLISTED, ApplicationStatus.SUBMITTED].includes(a.status)).length,
      },
      kpis: {
        communityCredit: stats.satisfactionPercent,
        ratingAverage: stats.ratingAverage,
        listenersThisMonth: thisMonthListeners,
        listenersGrowthPercent: growth(thisMonthListeners, lastMonthListeners),
        revenueThisMonth: revenueByMonth[5].amount,
        revenueGrowthPercent: growth(revenueByMonth[5].amount, revenueByMonth[4].amount),
      },
      productions: productionCards.map((c) => ({
        ...c,
        role: memberships.find((m) => m.editionId === c.id)?.role ?? null,
        nextDue: nextDue.find((e) => e.editionId === c.id) ?? null,
      })),
      revenueByMonth,
      shareNote: agreement,
      applications: apps.map((a, i) => {
        const call = appCalls.find((c) => c.id === a.callId);
        return {
          id: a.id,
          status: a.status,
          supportCount: a.supportCount,
          supportRank: ranks[i],
          editorialFeedback: a.status === ApplicationStatus.REJECTED || a.status === ApplicationStatus.SELECTED ? a.editorialFeedback : null,
          call: call ? { id: call.id, status: call.status, daysLeft: daysLeft(call), closesAt: call.closesAt } : null,
          edition: appEditions.find((e) => e.id === a.editionId) ?? null,
        };
      }),
      recommendedCalls: await this.castingQuery.openCalls(actor.id, 3),
    };
  }
}
