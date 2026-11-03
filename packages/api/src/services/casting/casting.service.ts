import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import {
  AgreementStatus,
  ApplicationStatus,
  AudioAssetKind,
  AudioAssetStatus,
  BookRequestStatus,
  CandidateSignals,
  DEFAULT_CALL_CONFIG,
  DEFAULT_SCORING,
  DomainError,
  EditionNarratorStatus,
  EditionStatus,
  FeePolicy,
  NarratorCallStatus,
  ProposalKind,
  SelectionScoringConfig,
  TechnicalCheck,
  applicationMachine,
  assertAcceptingApplications,
  assertCanApply,
  assertCanOpenCasting,
  assertCanSupportApplication,
  assertCanWithdraw,
  assertValidCallConfig,
  assertValidScoring,
  assertValidSelection,
  bookRequestMachine,
  briefFit,
  equalNarratorSplits,
  invariant,
  isActiveNarrator,
  narratorCallMachine,
  requireNarrator,
  scoreCandidates,
  statusAfterTechnicalCheck,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import {
  ApplicationSupport,
  EditorialEvaluation,
  NarratorApplication,
  NarratorCall,
  SelectionDecision,
  SelectionDecisionStatus,
} from './entities/casting.entities';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { Book } from '../books/entities/book.entity';
import { BookRequest } from '../requests/entities/request.entities';
import { RevenueAgreement } from '../finance/entities/finance.entities';
import {
  AudioAsset,
  ProcessingJob,
  ProcessingJobKind,
  UploadPurpose,
  UploadSession,
  UploadSessionStatus,
} from '../media/entities/media.entities';
import { RightsHolder } from '../books/entities/rights.entities';
import { EditionsService } from '../editions/editions.service';
import { ProposalsService } from '../proposals/proposals.service';
import { MediaRegistry } from '../media/media.registry';
import { NarratorStatsService } from '../reputation/narrator-stats.service';
import { ApplyDto, EvaluationDto, FinalizeSelectionDto, OpenCallDto } from './dto/casting.dto';

/** Casting commands: calls, applications, community support, evaluation, selection. */
@Injectable()
export class CastingService implements OnModuleInit {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly editions: EditionsService,
    private readonly proposals: ProposalsService,
    private readonly registry: MediaRegistry,
    private readonly stats: NarratorStatsService,
    @InjectRepository(NarratorCall) private readonly calls: Repository<NarratorCall>,
    @InjectRepository(NarratorApplication) private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(EditorialEvaluation) private readonly evaluations: Repository<EditorialEvaluation>,
    @InjectRepository(SelectionDecision) private readonly decisions: Repository<SelectionDecision>,
    @InjectRepository(Edition) private readonly editionRepo: Repository<Edition>,
  ) {}

  /** Audition uploads: only active narrators, only while the call accepts applications. */
  onModuleInit() {
    this.registry.onUpload(UploadPurpose.AUDITION, {
      authorize: async (actor, contextId) => {
        requireNarrator(actor);
        const call = await must(this.calls.findOne({ where: { id: contextId ?? '' } }), 'call');
        assertAcceptingApplications(call);
      },
      completed: () => Promise.resolve({ kind: ProcessingJobKind.AUDITION, subjectId: null }),
    });
    this.registry.onProcessed(ProcessingJobKind.AUDITION, {
      succeeded: () => Promise.resolve(),
      failed: () => Promise.resolve(),
    });
  }

  // ------------------------------------------------------------ calls

  openCall(actor: AuthUser, editionId: string, dto: OpenCallDto) {
    return this.uow.run(async (tx) => {
      const edition = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      const book = await tx.repo(Book).findOneByOrFail({ id: edition.bookId });
      assertCanOpenCasting({ edition, rightsStatus: book.rightsStatus, hasFinalBrief: !!edition.creativeBrief });
      const opensAt = dto.opensAt ? new Date(dto.opensAt) : new Date();
      const config = {
        ...DEFAULT_CALL_CONFIG,
        slots: dto.slots,
        opensAt,
        closesAt: new Date(dto.closesAt),
        maxSupportsPerUser: dto.maxSupportsPerUser ?? DEFAULT_CALL_CONFIG.maxSupportsPerUser,
        auditionMinSeconds: dto.auditionMinSec ?? DEFAULT_CALL_CONFIG.auditionMinSeconds,
        auditionMaxSeconds: dto.auditionMaxSec ?? DEFAULT_CALL_CONFIG.auditionMaxSeconds,
        allowReapplyAfterWithdraw: dto.allowReapplyAfterWithdraw ?? DEFAULT_CALL_CONFIG.allowReapplyAfterWithdraw,
      };
      assertValidCallConfig(config);
      const scoring = dto.scoringConfig ?? DEFAULT_SCORING;
      assertValidScoring(scoring);

      const call = await tx.repo(NarratorCall).save(
        tx.repo(NarratorCall).create({
          editionId,
          status: opensAt <= new Date() ? NarratorCallStatus.OPEN : NarratorCallStatus.SCHEDULED,
          slots: config.slots,
          opensAt,
          closesAt: config.closesAt,
          resultsExpectedAt: dto.resultsExpectedAt ? new Date(dto.resultsExpectedAt) : null,
          maxSupportsPerUser: config.maxSupportsPerUser,
          auditionMinSec: config.auditionMinSeconds,
          auditionMaxSec: config.auditionMaxSeconds,
          allowReapplyAfterWithdraw: config.allowReapplyAfterWithdraw,
          auditionText: dto.auditionText ?? null,
          auditionTextRef: dto.auditionTextRef ?? null,
          scoringConfig: scoring,
        }),
      );
      await this.editions.transition(tx, edition, EditionStatus.SELECTION, actor.id, 'narrator call opened');
      if (edition.requestId) {
        const r = await tx.repo(BookRequest).findOneByOrFail({ id: edition.requestId });
        if (bookRequestMachine.can(r.status, BookRequestStatus.NARRATOR_SELECTION)) {
          r.status = BookRequestStatus.NARRATOR_SELECTION;
          r.statusChangedAt = new Date();
          await tx.repo(BookRequest).save(r);
        }
      }
      tx.emit(
        'NarratorCallOpened',
        { callId: call.id, editionId, bookId: book.id, slots: call.slots, closesAt: call.closesAt.toISOString() },
        actor.id,
      );
      return call;
    });
  }

  private async callTransition(tx: Tx, call: NarratorCall, to: NarratorCallStatus) {
    call.status = narratorCallMachine.assert(call.status, to);
    await tx.repo(NarratorCall).save(call);
  }

  /** Window over → evaluation (also run by the scheduler). */
  closeCall(callId: string) {
    return this.uow.run(async (tx) => {
      const call = await must(tx.repo(NarratorCall).findOne({ where: { id: callId } }), 'call');
      await this.callTransition(tx, call, NarratorCallStatus.EVALUATING);
      return call;
    });
  }

  openScheduled(callId: string) {
    return this.uow.run(async (tx) => {
      const call = await must(tx.repo(NarratorCall).findOne({ where: { id: callId } }), 'call');
      await this.callTransition(tx, call, NarratorCallStatus.OPEN);
      return call;
    });
  }

  reopenCall(callId: string, closesAt: string) {
    return this.uow.run(async (tx) => {
      const call = await must(tx.repo(NarratorCall).findOne({ where: { id: callId } }), 'call');
      invariant(new Date(closesAt) > new Date(), 'call.window_invalid', 'new close date must be in the future');
      await this.callTransition(tx, call, NarratorCallStatus.OPEN);
      call.closesAt = new Date(closesAt);
      return tx.repo(NarratorCall).save(call);
    });
  }

  cancelCall(actor: AuthUser, callId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const call = await must(tx.repo(NarratorCall).findOne({ where: { id: callId } }), 'call');
      await this.callTransition(tx, call, NarratorCallStatus.CANCELLED);
      const edition = await tx.repo(Edition).findOneByOrFail({ id: call.editionId });
      if (edition.status === EditionStatus.SELECTION) {
        await this.editions.transition(tx, edition, EditionStatus.DRAFT, actor.id, reason);
      }
      return call;
    });
  }

  // ------------------------------------------------------------ applications

  /** A narrator applies with a creative proposal + audition (proposal is stored as kind NARRATOR). */
  async apply(actor: AuthUser, callId: string, dto: ApplyDto) {
    const app = await this.uow.run(async (tx) => {
      const call = await must(tx.repo(NarratorCall).findOne({ where: { id: callId } }), 'call');
      const edition = await tx.repo(Edition).findOneByOrFail({ id: call.editionId });
      const existing = await tx.repo(NarratorApplication).find({ where: { callId, narratorId: actor.id } });
      const member = await tx.repo(EditionNarrator).exist({
        where: { editionId: edition.id, userId: actor.id, status: EditionNarratorStatus.ACTIVE },
      });
      const base = {
        call,
        existing,
        isActiveNarrator: isActiveNarrator(actor),
        isAlreadyNarratorOfEdition: member,
        auditionBounds: { min: call.auditionMinSec, max: call.auditionMaxSec },
      };
      // eligibility first (duplicates, window, narrator status), then the audition itself
      assertCanApply({ ...base, auditionSeconds: call.auditionMinSec });
      const asset = await must(tx.repo(AudioAsset).findOne({ where: { id: dto.auditionAssetId } }), 'audition');
      invariant(asset.ownerId === actor.id && asset.kind === AudioAssetKind.AUDITION, 'application.audition_invalid', 'upload your audition for this call first');
      invariant(asset.status === AudioAssetStatus.READY, 'application.audition_processing', 'your audition is still processing');
      const upload = await tx.repo(UploadSession).findOne({
        where: {
          assetId: asset.id,
          ownerId: actor.id,
          purpose: UploadPurpose.AUDITION,
          status: UploadSessionStatus.COMPLETED,
        },
        order: { createdAt: 'DESC' },
      });
      invariant(
        upload?.contextId === callId,
        'application.audition_wrong_call',
        'upload your audition for this call first',
      );
      assertCanApply({ ...base, auditionSeconds: asset.durationSec });
      invariant(edition.directionId, 'application.no_direction', 'this edition has no direction process');
      const proposal = await this.proposals.createInTx(tx, actor, edition.directionId!, dto.proposal, ProposalKind.NARRATOR);

      // Technical QA: clean processing passes automatically; any warning goes to staff.
      const job = await tx.repo(ProcessingJob).findOne({ where: { assetId: asset.id }, order: { createdAt: 'DESC' } });
      const autoPass = !!job?.result && job.result.findings.length === 0;
      const app = await tx.repo(NarratorApplication).save(
        tx.repo(NarratorApplication).create({
          callId,
          editionId: edition.id,
          narratorId: actor.id,
          proposalId: proposal.id,
          auditionAssetId: asset.id,
          auditionDurationSec: asset.durationSec,
          auditionMarkers: dto.auditionMarkers ?? [],
          pitch: dto.pitch,
          availabilityNote: dto.availabilityNote ?? null,
          status: ApplicationStatus.SUBMITTED,
          technicalCheck: TechnicalCheck.PENDING,
          statusChangedAt: new Date(),
        }),
      );
      tx.emit('NarratorApplicationSubmitted', { applicationId: app.id, callId, narratorId: actor.id }, actor.id);
      if (autoPass) await this.applyTechnicalCheck(tx, app, TechnicalCheck.PASSED, null, null);
      return app;
    });
    return app;
  }

  private async applyTechnicalCheck(tx: Tx, app: NarratorApplication, result: TechnicalCheck, note: string | null, actorId: string | null) {
    invariant(app.status === ApplicationStatus.SUBMITTED, 'application.already_checked', 'technical check already done');
    const to = statusAfterTechnicalCheck(result);
    app.status = applicationMachine.assert(app.status, to);
    app.technicalCheck = result;
    app.technicalNote = note;
    app.statusChangedAt = new Date();
    if (result === TechnicalCheck.FAILED) app.editorialFeedback = note;
    await tx.repo(NarratorApplication).save(app);
    if (to === ApplicationStatus.REJECTED) {
      tx.emit('NarratorNotSelected', { applicationId: app.id, callId: app.callId, narratorId: app.narratorId }, actorId);
    }
  }

  technicalCheck(actor: AuthUser, applicationId: string, result: TechnicalCheck, note?: string) {
    return this.uow.run(async (tx) => {
      const app = await must(tx.repo(NarratorApplication).findOne({ where: { id: applicationId } }), 'application');
      await this.applyTechnicalCheck(tx, app, result, note ?? null, actor.id);
      return app;
    });
  }

  withdraw(actor: AuthUser, applicationId: string) {
    return this.uow.run(async (tx) => {
      const app = await must(tx.repo(NarratorApplication).findOne({ where: { id: applicationId } }), 'application');
      assertCanWithdraw(app, actor.id);
      if (app.status === ApplicationStatus.SELECTED) {
        // a selected narrator may step back only before production starts
        const edition = await tx.repo(Edition).findOneByOrFail({ id: app.editionId });
        invariant(
          edition.status === EditionStatus.READY_FOR_PRODUCTION,
          'application.withdraw_after_start',
          'production already started; contact the editorial team',
        );
        await tx.repo(EditionNarrator).update(
          { editionId: edition.id, userId: actor.id },
          { status: EditionNarratorStatus.REMOVED, removedAt: new Date() },
        );
      }
      app.status = ApplicationStatus.WITHDRAWN;
      app.statusChangedAt = new Date();
      // community support for a withdrawn audition is released
      await tx.repo(ApplicationSupport).delete({ applicationId: app.id });
      app.supportCount = 0;
      await tx.repo(NarratorApplication).save(app);
      return app;
    });
  }

  /** Editorial shortlist / reject (SELECTED is only reachable through finalizeSelection). */
  decide(actor: AuthUser, applicationId: string, action: 'shortlist' | 'unshortlist' | 'reject', feedback?: string, availabilityScore?: number) {
    return this.uow.run(async (tx) => {
      const app = await must(tx.repo(NarratorApplication).findOne({ where: { id: applicationId } }), 'application');
      const to =
        action === 'shortlist' ? ApplicationStatus.SHORTLISTED : action === 'unshortlist' ? ApplicationStatus.UNDER_REVIEW : ApplicationStatus.REJECTED;
      app.status = applicationMachine.assert(app.status, to);
      app.statusChangedAt = new Date();
      if (feedback !== undefined) app.editorialFeedback = feedback;
      if (availabilityScore !== undefined) app.availabilityScore = availabilityScore;
      await tx.repo(NarratorApplication).save(app);
      if (to === ApplicationStatus.SHORTLISTED) {
        tx.emit('NarratorShortlisted', { applicationId: app.id, callId: app.callId, narratorId: app.narratorId }, actor.id);
      }
      if (to === ApplicationStatus.REJECTED) {
        tx.emit('NarratorNotSelected', { applicationId: app.id, callId: app.callId, narratorId: app.narratorId }, actor.id);
      }
      return app;
    });
  }

  async evaluate(actor: AuthUser, applicationId: string, dto: EvaluationDto) {
    const app = await must(this.applications.findOne({ where: { id: applicationId } }), 'application');
    if (app.narratorId === actor.id) throw new DomainError('FORBIDDEN', 'evaluation.self', 'you cannot evaluate your own audition');
    for (const v of Object.values(dto.scores)) invariant(v >= 0 && v <= 10, 'evaluation.range', 'scores are 0–10');
    const existing = await this.evaluations.findOne({ where: { applicationId, reviewerId: actor.id } });
    return this.evaluations.save(
      Object.assign(existing ?? this.evaluations.create({ applicationId, reviewerId: actor.id }), {
        scores: dto.scores,
        overall: dto.overall,
        notes: dto.notes ?? null,
      }),
    );
  }

  // ------------------------------------------------------------ community support

  async support(actor: AuthUser, applicationId: string) {
    await this.uow.run(async (tx) => {
      const app = await must(tx.repo(NarratorApplication).findOne({ where: { id: applicationId } }), 'application');
      const call = await tx.repo(NarratorCall).findOneByOrFail({ id: app.callId });
      const repo = tx.repo(ApplicationSupport);
      assertCanSupportApplication({
        application: app,
        callStatus: call.status,
        supporterId: actor.id,
        supportsInCall: await repo.count({ where: { callId: call.id, userId: actor.id } }),
        maxSupportsPerUser: call.maxSupportsPerUser,
        alreadySupporting: await repo.exist({ where: { applicationId, userId: actor.id } }),
      });
      await repo.save(repo.create({ applicationId, callId: call.id, userId: actor.id }));
      app.supportCount = await repo.count({ where: { applicationId } });
      await tx.repo(NarratorApplication).save(app);
    });
    return this.supportState(actor.id, applicationId);
  }

  /** Support can be changed until the call closes. */
  async unsupport(actor: AuthUser, applicationId: string) {
    await this.uow.run(async (tx) => {
      const app = await must(tx.repo(NarratorApplication).findOne({ where: { id: applicationId } }), 'application');
      const call = await tx.repo(NarratorCall).findOneByOrFail({ id: app.callId });
      invariant(call.status === NarratorCallStatus.OPEN, 'application.support_closed', 'support is closed');
      await tx.repo(ApplicationSupport).delete({ applicationId, userId: actor.id });
      app.supportCount = await tx.repo(ApplicationSupport).count({ where: { applicationId } });
      await tx.repo(NarratorApplication).save(app);
    });
    return this.supportState(actor.id, applicationId);
  }

  async supportState(userId: string, applicationId: string) {
    const app = await this.applications.findOneByOrFail({ id: applicationId });
    const call = await this.calls.findOneByOrFail({ id: app.callId });
    const supports = await this.applications.manager.getRepository(ApplicationSupport).find({ where: { callId: call.id, userId } });
    return {
      applicationId,
      supportCount: app.supportCount,
      supported: supports.some((s) => s.applicationId === applicationId),
      used: supports.length,
      max: call.maxSupportsPerUser,
    };
  }

  // ------------------------------------------------------------ selection

  /** Transparent ranking with the call's scoring configuration. */
  async ranking(callId: string) {
    const call = await must(this.calls.findOne({ where: { id: callId } }), 'call');
    const edition = await this.editionRepo.findOneByOrFail({ id: call.editionId });
    const apps = await this.applications.find({
      where: { callId, status: Not(In([ApplicationStatus.WITHDRAWN])) },
    });
    const competing = apps.filter((a) => a.status !== ApplicationStatus.REJECTED);
    const [evals, stats, proposals] = await Promise.all([
      competing.length ? this.evaluations.find({ where: { applicationId: In(competing.map((a) => a.id)) } }) : Promise.resolve([]),
      this.stats.many(competing.map((a) => a.narratorId)),
      Promise.all(competing.map((a) => this.proposals.get(a.proposalId, null).catch(() => null))),
    ]);
    const brief = edition.creativeBrief?.items ?? [];
    const signals: CandidateSignals[] = competing.map((a, i) => {
      const ev = evals.filter((e) => e.applicationId === a.id);
      return {
        applicationId: a.id,
        narratorId: a.narratorId,
        status: a.status,
        technicalCheck: a.technicalCheck,
        communitySupport: a.supportCount,
        editorialScore: ev.length ? ev.reduce((s, e) => s + e.overall, 0) / ev.length : null,
        reputation: stats.get(a.narratorId)?.reputation ?? 50,
        briefFit: briefFit(brief, proposals[i]?.optionChoices ?? {}).ratio,
        availability: a.availabilityScore,
      };
    });
    const config: SelectionScoringConfig = call.scoringConfig ?? DEFAULT_SCORING;
    return { call, config, ranking: scoreCandidates(signals, config) };
  }

  /**
   * Finalizes narrator selection. Selected applications become edition
   * narrators; all other competing applications are rejected; the edition is
   * ready for production and a draft revenue agreement is prepared.
   */
  async finalizeSelection(actor: AuthUser, callId: string, dto: FinalizeSelectionDto) {
    const { call, config, ranking } = await this.ranking(callId);
    return this.uow.run(async (tx) => {
      const fresh = await tx.repo(NarratorCall).findOneByOrFail({ id: callId });
      const { overrides } = assertValidSelection({
        callStatus: fresh.status,
        slots: fresh.slots,
        picks: dto.picks,
        candidates: ranking,
        overrideReason: dto.overrideReason,
      });
      const edition = await tx.repo(Edition).findOneByOrFail({ id: call.editionId });
      const apps = await tx.repo(NarratorApplication).find({ where: { callId } });

      const pickedIds = dto.picks.map((p) => p.applicationId);
      let order = 0;
      for (const pick of dto.picks) {
        const app = apps.find((a) => a.id === pick.applicationId)!;
        app.status = applicationMachine.assert(app.status, ApplicationStatus.SELECTED);
        app.statusChangedAt = new Date();
        app.editorialFeedback = pick.rationale;
        await tx.repo(NarratorApplication).save(app);
        const existing = await tx.repo(EditionNarrator).findOne({ where: { editionId: edition.id, userId: app.narratorId } });
        await tx.repo(EditionNarrator).save(
          Object.assign(existing ?? tx.repo(EditionNarrator).create({ editionId: edition.id, userId: app.narratorId }), {
            role: pick.role,
            status: EditionNarratorStatus.ACTIVE,
            applicationId: app.id,
            sortOrder: order++,
            removedAt: null,
          }),
        );
        tx.emit('NarratorSelected', { applicationId: app.id, callId, editionId: edition.id, narratorId: app.narratorId, role: pick.role }, actor.id);
      }
      for (const app of apps.filter((a) => !pickedIds.includes(a.id))) {
        if (applicationMachine.can(app.status, ApplicationStatus.REJECTED)) {
          app.status = ApplicationStatus.REJECTED;
          app.statusChangedAt = new Date();
          app.editorialFeedback = app.editorialFeedback ?? dto.defaultFeedback ?? null;
          await tx.repo(NarratorApplication).save(app);
          tx.emit('NarratorNotSelected', { applicationId: app.id, callId, narratorId: app.narratorId }, actor.id);
        }
      }

      fresh.status = narratorCallMachine.assert(fresh.status, NarratorCallStatus.FINALIZED);
      fresh.finalizedAt = new Date();
      await tx.repo(NarratorCall).save(fresh);
      await this.editions.transition(tx, edition, EditionStatus.READY_FOR_PRODUCTION, actor.id, 'narrators selected');

      const decision = await tx.repo(SelectionDecision).save(
        tx.repo(SelectionDecision).create({
          callId,
          status: SelectionDecisionStatus.FINALIZED,
          ranking,
          scoringConfig: config,
          picks: dto.picks,
          overrideReason: overrides.length ? (dto.overrideReason ?? null) : null,
          publicSummary: dto.publicSummary ?? null,
          publicNote: dto.publicNote ?? null,
          decidedById: actor.id,
          finalizedAt: new Date(),
        }),
      );

      // Draft commercial agreement for the new production (editable until activated).
      const narratorIds = dto.picks.map((p) => apps.find((a) => a.id === p.applicationId)!.narratorId);
      const hasAgreement = await tx.repo(RevenueAgreement).exist({ where: { editionId: edition.id } });
      if (!hasAgreement) {
        const book = await tx.repo(Book).findOneByOrFail({ id: edition.bookId });
        const holder = book.publisher ? await tx.repo(RightsHolder).findOne({ where: { name: book.publisher } }) : null;
        await tx.repo(RevenueAgreement).save(
          tx.repo(RevenueAgreement).create({
            editionId: edition.id,
            version: 1,
            status: AgreementStatus.DRAFT,
            terms: {
              platformBps: 3000,
              narratorPoolBps: 4000,
              rightsHolderBps: 3000,
              narratorSplits: equalNarratorSplits(narratorIds),
              rightsHolderPartyId: holder?.id ?? null,
              rightsHolderName: holder?.name ?? book.publisher ?? book.author,
              feePolicy: FeePolicy.DEDUCT_FROM_GROSS,
            },
            createdById: actor.id,
            note: 'draft created at narrator selection — review before activation',
          }),
        );
      }
      tx.emit('NarratorSelectionFinalized', { callId, editionId: edition.id, narratorIds }, actor.id);
      return decision;
    });
  }
}
