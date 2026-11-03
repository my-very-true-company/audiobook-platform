import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import {
  ApplicationStatus,
  COMPETING_STATUSES,
  ModerationStatus,
  NarratorCallStatus,
  TechnicalCheck,
  briefFit,
  daysLeft,
  isCompeting,
} from '@nava/domain';
import { must } from 'src/shared/utils/text';
import {
  ApplicationSupport,
  EditorialEvaluation,
  NarratorApplication,
  NarratorCall,
  SelectionDecision,
  SelectionDecisionStatus,
} from './entities/casting.entities';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { CreativeProposal } from '../proposals/entities/proposal.entities';
import { BookRequest } from '../requests/entities/request.entities';
import { NarratorProfile } from '../users/entities/narrator-profile.entity';
import { EditionsQuery } from '../editions/editions.query';
import { NarratorsQuery } from '../reputation/narrators.query';

@Injectable()
export class CastingQuery {
  constructor(
    private readonly editionsQuery: EditionsQuery,
    private readonly narratorsQuery: NarratorsQuery,
    @InjectRepository(NarratorCall) private readonly calls: Repository<NarratorCall>,
    @InjectRepository(NarratorApplication)
    private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(ApplicationSupport) private readonly supports: Repository<ApplicationSupport>,
    @InjectRepository(EditorialEvaluation)
    private readonly evaluations: Repository<EditorialEvaluation>,
    @InjectRepository(SelectionDecision) private readonly decisions: Repository<SelectionDecision>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(EditionNarrator) private readonly members: Repository<EditionNarrator>,
    @InjectRepository(CreativeProposal) private readonly proposals: Repository<CreativeProposal>,
    @InjectRepository(BookRequest) private readonly requests: Repository<BookRequest>,
    @InjectRepository(NarratorProfile) private readonly profiles: Repository<NarratorProfile>,
  ) {}

  /** Narrator call page ("رقابت گویندگان"). */
  async call(callId: string, viewerId: string | null) {
    const call = await must(this.calls.findOne({ where: { id: callId } }), 'call');
    const edition = await this.editionsQuery.page(call.editionId, viewerId);
    const [applicants, competing, request, viewerSupports, viewerApplication, decision] =
      await Promise.all([
        this.applications.count({ where: { callId, status: Not(ApplicationStatus.WITHDRAWN) } }),
        this.applications.count({
          where: {
            callId,
            status: In([...COMPETING_STATUSES, ApplicationStatus.SELECTED]),
            technicalCheck: TechnicalCheck.PASSED,
          },
        }),
        edition.id
          ? this.requests.findOne({ where: { editionId: call.editionId } })
          : Promise.resolve(null),
        viewerId
          ? this.supports.find({ where: { callId, userId: viewerId } })
          : Promise.resolve([] as ApplicationSupport[]),
        viewerId
          ? this.applications.findOne({
              where: { callId, narratorId: viewerId, status: Not(ApplicationStatus.WITHDRAWN) },
            })
          : Promise.resolve(null),
        this.decisions.findOne({ where: { callId, status: SelectionDecisionStatus.FINALIZED } }),
      ]);
    const selected =
      call.status === NarratorCallStatus.FINALIZED
        ? await this.members.find({
            where: { editionId: call.editionId },
            order: { sortOrder: 'ASC' },
          })
        : [];
    return {
      id: call.id,
      status: call.status,
      slots: call.slots,
      opensAt: call.opensAt,
      closesAt: call.closesAt,
      resultsExpectedAt: call.resultsExpectedAt,
      daysLeft: call.status === NarratorCallStatus.OPEN ? daysLeft(call) : 0,
      auditionText: call.auditionText,
      auditionTextRef: call.auditionTextRef,
      auditionMinSec: call.auditionMinSec,
      auditionMaxSec: call.auditionMaxSec,
      maxSupportsPerUser: call.maxSupportsPerUser,
      /** how selection works — the weights are public (transparency) */
      scoringWeights: call.scoringConfig?.weights ?? null,
      stats: {
        applicants,
        competingAuditions: competing,
        waitingListeners: request?.supporterCount ?? 0,
      },
      slotsFilled: selected.length,
      edition,
      decisionId: decision?.id ?? null,
      viewer: viewerId
        ? {
            supportedApplicationIds: viewerSupports.map((s) => s.applicationId),
            supportsUsed: viewerSupports.length,
            applicationId: viewerApplication?.id ?? null,
            applicationStatus: viewerApplication?.status ?? null,
          }
        : null,
    };
  }

  private async present(
    apps: NarratorApplication[],
    viewerId: string | null,
    briefItems: { dimensionKey: string; optionKeys?: string[]; label: string; value: string }[],
  ) {
    if (!apps.length) return [];
    const [narrators, proposals, supported] = await Promise.all([
      this.narratorsQuery.card(apps.map((a) => a.narratorId)),
      this.proposals.find({ where: { id: In(apps.map((a) => a.proposalId)) } }),
      viewerId
        ? this.supports.find({
            where: { userId: viewerId, applicationId: In(apps.map((a) => a.id)) },
          })
        : Promise.resolve([] as ApplicationSupport[]),
    ]);
    return apps.map((a) => {
      const p = proposals.find((x) => x.id === a.proposalId);
      const fit = briefFit(briefItems, p?.optionChoices ?? {});
      return {
        id: a.id,
        callId: a.callId,
        status: a.status,
        technicalCheck: a.technicalCheck,
        pitch: a.pitch,
        auditionDurationSec: a.auditionDurationSec,
        auditionMarkers: a.auditionMarkers,
        supportCount: a.supportCount,
        commentCount: a.commentCount,
        createdAt: a.createdAt,
        narrator: narrators.find((n) => n.id === a.narratorId) ?? null,
        proposal: p
          ? {
              id: p.id,
              title: p.title,
              description: p.description,
              approach: p.approach,
              optionChoices: p.optionChoices,
              tags: p.tags,
            }
          : null,
        briefFit: {
          ...fit,
          matchedItems: briefItems
            .filter((b) => b.optionKeys?.includes((p?.optionChoices ?? {})[b.dimensionKey]))
            .map((b) => b.value),
        },
        viewerSupported: supported.some((s) => s.applicationId === a.id),
      };
    });
  }

  /** Public audition list: only competing, technically approved, visible auditions. */
  async listApplications(callId: string, viewerId: string | null, sort: 'top' | 'new' = 'top') {
    const call = await must(this.calls.findOne({ where: { id: callId } }), 'call');
    const edition = await this.editions.findOneByOrFail({ id: call.editionId });
    const rows = await this.applications.find({
      where: {
        callId,
        status: In([...COMPETING_STATUSES, ApplicationStatus.SELECTED]),
        technicalCheck: TechnicalCheck.PASSED,
        moderationStatus: ModerationStatus.VISIBLE,
      },
      order: sort === 'new' ? { createdAt: 'DESC' } : { supportCount: 'DESC' },
    });
    return this.present(rows, viewerId, edition.creativeBrief?.items ?? []);
  }

  /** Audition detail ("جزئیات پیشنهاد گوینده"). */
  async application(applicationId: string, viewerId: string | null) {
    const app = await must(
      this.applications.findOne({ where: { id: applicationId } }),
      'application',
    );
    const isOwner = viewerId === app.narratorId;
    if (!isCompeting(app) && app.status !== ApplicationStatus.SELECTED && !isOwner) {
      await must(Promise.resolve(null), 'application');
    }
    const call = await this.calls.findOneByOrFail({ id: app.callId });
    const edition = await this.editions.findOneByOrFail({ id: app.editionId });
    const [presented] = await this.present([app], viewerId, edition.creativeBrief?.items ?? []);
    const competingIds = (
      await this.applications.find({
        where: {
          callId: call.id,
          status: In([...COMPETING_STATUSES]),
          technicalCheck: TechnicalCheck.PASSED,
        },
        order: { supportCount: 'DESC' },
        select: { id: true },
      })
    ).map((a) => a.id);
    const narratorEditions = await this.narratorsQuery
      .profile(app.narratorId, viewerId)
      .catch(() => null);
    const viewerSupports = viewerId
      ? await this.supports.count({ where: { callId: call.id, userId: viewerId } })
      : 0;
    return {
      ...presented,
      call: {
        id: call.id,
        status: call.status,
        slots: call.slots,
        closesAt: call.closesAt,
        auditionTextRef: call.auditionTextRef,
        maxSupportsPerUser: call.maxSupportsPerUser,
      },
      edition: {
        id: edition.id,
        title: edition.title,
        bookId: edition.bookId,
        creativeBrief: edition.creativeBrief,
      },
      supportRank: competingIds.indexOf(app.id) + 1 || null,
      competingCount: competingIds.length,
      previousWorks: narratorEditions?.works.filter((w) => w.id !== edition.id).slice(0, 6) ?? [],
      viewer: viewerId
        ? {
            supportsUsed: viewerSupports,
            isOwner,
            editorialFeedback: isOwner ? app.editorialFeedback : null,
          }
        : null,
    };
  }

  /** "نتیجهٔ انتخاب گوینده" */
  async result(callId: string) {
    const call = await must(this.calls.findOne({ where: { id: callId } }), 'call');
    const decision = await must(
      this.decisions.findOne({ where: { callId, status: SelectionDecisionStatus.FINALIZED } }),
      'decision',
    );
    const edition = await this.editionsQuery.card(call.editionId);
    const ids = decision.picks.map((p) => p.applicationId);
    const apps = await this.applications.find({ where: { id: In(ids) } });
    const narrators = await this.narratorsQuery.card(apps.map((a) => a.narratorId));
    const supportOrder = [...decision.ranking]
      .sort((a, b) => b.communitySupport - a.communitySupport)
      .map((r) => r.applicationId);
    const [proposalCount, auditions, supporters] = await Promise.all([
      this.applications.count({ where: { callId, status: Not(ApplicationStatus.WITHDRAWN) } }),
      this.applications.count({ where: { callId, technicalCheck: TechnicalCheck.PASSED } }),
      this.supports
        .createQueryBuilder('s')
        .select('COUNT(DISTINCT s.userId)', 'n')
        .where('s.callId = :callId', { callId })
        .getRawOne<{ n: string }>(),
    ]);
    return {
      callId,
      edition,
      finalizedAt: decision.finalizedAt,
      publicSummary: decision.publicSummary,
      publicNote: decision.publicNote,
      counts: { proposals: proposalCount, auditions, supporters: Number(supporters?.n ?? 0) },
      picks: decision.picks.map((p) => {
        const app = apps.find((a) => a.id === p.applicationId)!;
        const scored = decision.ranking.find((r) => r.applicationId === p.applicationId);
        return {
          applicationId: p.applicationId,
          role: p.role,
          rationale: p.rationale,
          narrator: narrators.find((n) => n.id === app.narratorId) ?? null,
          editorialScore: scored?.editorialScore ?? null,
          communitySupport: scored?.communitySupport ?? app.supportCount,
          supportRank: supportOrder.indexOf(p.applicationId) + 1,
        };
      }),
    };
  }

  /** Open & upcoming calls; for narrators, sorted by tag affinity ("فراخوان‌های مناسب شما"). */
  async openCalls(viewerId: string | null, limit = 12) {
    const calls = await this.calls.find({
      where: { status: In([NarratorCallStatus.OPEN, NarratorCallStatus.SCHEDULED]) },
      order: { closesAt: 'ASC' },
    });
    const cards = await this.editionsQuery.cards(
      await this.editions.find({ where: { id: In(calls.map((c) => c.editionId)) } }),
      viewerId,
    );
    const counts = calls.length
      ? await this.applications
          .createQueryBuilder('a')
          .select('a.callId', 'callId')
          .addSelect('COUNT(*)', 'n')
          .where('a.callId IN (:...ids)', { ids: calls.map((c) => c.id) })
          .andWhere('a.status != :w', { w: ApplicationStatus.WITHDRAWN })
          .groupBy('a.callId')
          .getRawMany<{ callId: string; n: string }>()
      : [];
    const myTags = viewerId
      ? ((await this.profiles.findOne({ where: { userId: viewerId } }))?.tags ?? [])
      : [];
    const items = calls.map((c) => {
      const edition = cards.find((e) => e.id === c.editionId)!;
      const affinity = edition.tags.filter((t) =>
        myTags.some((m) => t.includes(m) || m.includes(t)),
      ).length;
      return {
        id: c.id,
        status: c.status,
        slots: c.slots,
        opensAt: c.opensAt,
        closesAt: c.closesAt,
        daysLeft: daysLeft(c),
        applicants: Number(counts.find((x) => x.callId === c.id)?.n ?? 0),
        edition,
        affinity,
      };
    });
    return items.sort((a, b) => b.affinity - a.affinity).slice(0, limit);
  }

  /** Staff view with ranking breakdown & evaluations. */
  async adminCall(callId: string) {
    const call = await must(this.calls.findOne({ where: { id: callId } }), 'call');
    const edition = await this.editions.findOneByOrFail({ id: call.editionId });
    const apps = await this.applications.find({ where: { callId }, order: { createdAt: 'ASC' } });
    const evals = apps.length
      ? await this.evaluations.find({ where: { applicationId: In(apps.map((a) => a.id)) } })
      : [];
    const presented = await this.present(apps, null, edition.creativeBrief?.items ?? []);
    return {
      call,
      edition: {
        id: edition.id,
        title: edition.title,
        status: edition.status,
        creativeBrief: edition.creativeBrief,
      },
      applications: presented.map((p) => ({
        ...p,
        evaluations: evals.filter((e) => e.applicationId === p.id),
      })),
      decision: await this.decisions.findOne({ where: { callId }, order: { createdAt: 'DESC' } }),
    };
  }

  adminCalls(status?: NarratorCallStatus) {
    return this.calls.find({
      where: status ? { status } : {},
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }
}
