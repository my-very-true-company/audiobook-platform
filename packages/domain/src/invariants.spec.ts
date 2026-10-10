import {
  ApplicationStatus,
  BookRequestStatus,
  DEFAULT_DIMENSIONS,
  DomainError,
  EditionStatus,
  EpisodeStatus,
  FeePolicy,
  LedgerAccountType,
  ModerationStatus,
  NarratorCallStatus,
  PaymentStatus,
  PublicationStatus,
  ReleaseMode,
  RevenueShareTerms,
  RightsStatus,
  TechnicalCheck,
  aggregateVotes,
  allocate,
  applicationMachine,
  assertCanApply,
  assertCanCreateEdition,
  assertCanOpenRequest,
  assertCanPublishEdition,
  assertCanPublishEpisode,
  assertCanStartProduction,
  assertCanSupport,
  assertCanSupportApplication,
  assertCanUpload,
  assertPurchaseGrantsEntitlement,
  assertValidSelection,
  balanceOf,
  crossedMilestones,
  decideStreamAccess,
  distributeSale,
  episodeMachine,
  productionProgress,
  refundReversal,
  scoreCandidates,
} from './index';

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return (e as DomainError).code;
  }
  return undefined;
};

const future = new Date(Date.now() + 7 * 86_400_000);
const past = new Date(Date.now() - 86_400_000);

describe('demand', () => {
  it('a user cannot support the same request twice', () => {
    const r = { status: BookRequestStatus.GATHERING_DEMAND, supporterCount: 10, demandTarget: 100 };
    expect(code(() => assertCanSupport(r, true))).toBe('request.already_supported');
    expect(code(() => assertCanSupport(r, false))).toBeUndefined();
  });

  it('a book has at most one active request', () => {
    expect(code(() => assertCanOpenRequest([BookRequestStatus.FULFILLED]))).toBeUndefined();
    expect(code(() => assertCanOpenRequest([BookRequestStatus.UNAVAILABLE]))).toBe(
      'request.already_active',
    );
  });

  it('reports crossed milestones including the target', () => {
    expect(crossedMilestones(990, 1001, 1000)).toEqual([1000]);
    expect(crossedMilestones(99, 260, 2000)).toEqual([100, 250]);
    expect(crossedMilestones(500, 499, 1000)).toEqual([]);
  });
});

describe('creative direction', () => {
  it('aggregates votes into percentages summing to 100 and detects close races', () => {
    const results = aggregateVotes(DEFAULT_DIMENSIONS, [
      { dimensionKey: 'narrator_count', optionKey: 'multiple', count: 57 },
      { dimensionKey: 'narrator_count', optionKey: 'single', count: 43 },
      { dimensionKey: 'music', optionKey: 'limited', count: 82 },
      { dimensionKey: 'music', optionKey: 'none', count: 12 },
      { dimensionKey: 'music', optionKey: 'cinematic', count: 6 },
    ]);
    const count = results.find((r) => r.key === 'narrator_count')!;
    expect(count.leader!.key).toBe('multiple');
    expect(count.closeRace).toBe(true);
    const music = results.find((r) => r.key === 'music')!;
    expect(music.options.reduce((a, o) => a + o.percent, 0)).toBe(100);
    expect(music.closeRace).toBe(false);
  });
});

describe('casting', () => {
  const call = {
    status: NarratorCallStatus.OPEN,
    opensAt: past,
    closesAt: future,
    allowReapplyAfterWithdraw: false,
  };
  const base = {
    call,
    existing: [],
    isActiveNarrator: true,
    isAlreadyNarratorOfEdition: false,
    auditionSeconds: 150,
    auditionBounds: { min: 120, max: 300 },
  };

  it('a narrator cannot apply twice to the same call', () => {
    expect(code(() => assertCanApply(base))).toBeUndefined();
    expect(
      code(() => assertCanApply({ ...base, existing: [{ status: ApplicationStatus.SUBMITTED }] })),
    ).toBe('application.duplicate');
  });

  it('re-application after withdrawal is an explicit rule', () => {
    const withdrawn = [{ status: ApplicationStatus.WITHDRAWN }];
    expect(code(() => assertCanApply({ ...base, existing: withdrawn }))).toBe('application.duplicate');
    expect(
      code(() =>
        assertCanApply({
          ...base,
          existing: withdrawn,
          call: { ...call, allowReapplyAfterWithdraw: true },
        }),
      ),
    ).toBeUndefined();
  });

  it('listeners without narrator profile cannot apply', () => {
    expect(code(() => assertCanApply({ ...base, isActiveNarrator: false }))).toBe(
      'application.not_narrator',
    );
  });

  it('SELECTED and REJECTED are mutually exclusive', () => {
    expect(applicationMachine.can(ApplicationStatus.SELECTED, ApplicationStatus.REJECTED)).toBe(false);
    expect(applicationMachine.can(ApplicationStatus.REJECTED, ApplicationStatus.SELECTED)).toBe(false);
  });

  it('limits audition support per user and forbids self support', () => {
    const application = {
      id: 'a1',
      narratorId: 'n1',
      status: ApplicationStatus.UNDER_REVIEW,
      technicalCheck: TechnicalCheck.PASSED,
      moderationStatus: ModerationStatus.VISIBLE,
    };
    const input = {
      application,
      callStatus: NarratorCallStatus.OPEN,
      supporterId: 'u1',
      supportsInCall: 3,
      maxSupportsPerUser: 3,
      alreadySupporting: false,
    };
    expect(code(() => assertCanSupportApplication(input))).toBe('application.support_limit');
    expect(code(() => assertCanSupportApplication({ ...input, supporterId: 'n1' }))).toBe(
      'application.self_support',
    );
  });

  it('most community votes do not automatically win', () => {
    const ranked = scoreCandidates([
      {
        applicationId: 'popular',
        narratorId: 'n1',
        status: ApplicationStatus.SHORTLISTED,
        technicalCheck: TechnicalCheck.PASSED,
        communitySupport: 340,
        editorialScore: 5.5, // below gate (noisy recording)
        reputation: 60,
        briefFit: 0.6,
        availability: 1,
      },
      {
        applicationId: 'quality',
        narratorId: 'n2',
        status: ApplicationStatus.SHORTLISTED,
        technicalCheck: TechnicalCheck.PASSED,
        communitySupport: 281,
        editorialScore: 9.4,
        reputation: 80,
        briefFit: 1,
        availability: 1,
      },
    ]);
    expect(ranked[0].applicationId).toBe('quality');
    expect(ranked.find((c) => c.applicationId === 'popular')!.eligible).toBe(false);
  });

  it('cannot select more narrators than slots, overrides need justification', () => {
    const candidates = scoreCandidates(
      ['a', 'b', 'c'].map((id, i) => ({
        applicationId: id,
        narratorId: `n${i}`,
        status: ApplicationStatus.SHORTLISTED,
        technicalCheck: TechnicalCheck.PASSED,
        communitySupport: 100 - i,
        editorialScore: 9 - i * 2, // c falls below the gate
        reputation: 50,
        briefFit: 1,
        availability: 1,
      })),
    );
    const pick = (id: string) => ({ applicationId: id, role: 'راوی', rationale: '' });
    expect(
      code(() =>
        assertValidSelection({
          callStatus: NarratorCallStatus.EVALUATING,
          slots: 2,
          picks: [pick('a'), pick('b'), pick('c')],
          candidates,
        }),
      ),
    ).toBe('selection.over_capacity');
    expect(
      code(() =>
        assertValidSelection({
          callStatus: NarratorCallStatus.EVALUATING,
          slots: 2,
          picks: [pick('a'), pick('c')],
          candidates,
        }),
      ),
    ).toBe('selection.override_reason_required');
  });
});

describe('editions & production', () => {
  it('a book with unavailable rights cannot enter production', () => {
    expect(
      code(() =>
        assertCanStartProduction({
          edition: {
            status: EditionStatus.READY_FOR_PRODUCTION,
            publicationStatus: PublicationStatus.UNPUBLISHED,
            releaseMode: ReleaseMode.EPISODIC,
            minEpisodesForRelease: 1,
          },
          rightsStatus: RightsStatus.UNAVAILABLE,
          activeNarrators: 1,
          hasActiveRevenueAgreement: true,
          episodeCount: 10,
        }),
      ),
    ).toBe('rights.produce_not_allowed');
  });

  it('prevents duplicate interpretations of the same book', () => {
    expect(
      code(() =>
        assertCanCreateEdition({
          rightsStatus: RightsStatus.LICENSED,
          interpretationLabel: 'نسخهٔ سینمایی',
          liveEditionLabels: ['نسخه سینمایی'],
          requestHasLiveEdition: false,
        }),
      ),
    ).toBe('edition.duplicate_interpretation');
  });

  it('a published edition needs at least one narrator', () => {
    expect(
      code(() =>
        assertCanPublishEdition({
          edition: {
            status: EditionStatus.IN_PRODUCTION,
            publicationStatus: PublicationStatus.UNPUBLISHED,
            releaseMode: ReleaseMode.EPISODIC,
            minEpisodesForRelease: 1,
          },
          rightsStatus: RightsStatus.LICENSED,
          activeNarrators: 0,
          releasableEpisodes: 3,
          priceIsValid: true,
          isModerationBlocked: false,
        }),
      ),
    ).toBe('edition.not_publishable');
  });

  const ctx = {
    editionStatus: EditionStatus.IN_PRODUCTION,
    publicationStatus: PublicationStatus.UNPUBLISHED,
    rightsStatus: RightsStatus.LICENSED,
    activeNarratorIds: ['n1'],
  };
  const episode = {
    id: 'e1',
    number: 1,
    status: EpisodeStatus.NOT_STARTED,
    publishedRevisionId: null,
    assignedNarratorIds: [],
    dueDate: null,
  };

  it('only selected narrators can upload', () => {
    expect(code(() => assertCanUpload('stranger', episode, ctx))).toBe('episode.not_edition_narrator');
    expect(code(() => assertCanUpload('n1', episode, ctx))).toBeUndefined();
  });

  it('a published episode is not silently editable', () => {
    const published = { ...episode, status: EpisodeStatus.PUBLISHED, publishedRevisionId: 'r1' };
    expect(code(() => assertCanUpload('n1', published, ctx))).toBe(
      'episode.published_requires_revision',
    );
    expect(
      code(() =>
        assertCanUpload('n1', published, ctx, {
          isRevisionOfPublished: true,
          revisionReason: 'fix noise at 12:40',
        }),
      ),
    ).toBeUndefined();
  });

  it('rejects arbitrary episode transitions', () => {
    expect(episodeMachine.can(EpisodeStatus.NOT_STARTED, EpisodeStatus.PUBLISHED)).toBe(false);
    expect(episodeMachine.can(EpisodeStatus.REVISION_REQUIRED, EpisodeStatus.UPLOADED)).toBe(true);
  });

  it('a published episode must belong to a published edition', () => {
    const approved = { ...episode, status: EpisodeStatus.APPROVED };
    expect(code(() => assertCanPublishEpisode(approved, ctx))).toBe('episode.edition_not_published');
  });

  it('computes progress from episode states', () => {
    const eps = [
      ...Array(7).fill({ status: EpisodeStatus.PUBLISHED, publishedRevisionId: 'r', dueDate: null }),
      ...Array(5).fill({ status: EpisodeStatus.READY_FOR_REVIEW, publishedRevisionId: null, dueDate: null }),
      ...Array(12).fill({ status: EpisodeStatus.NOT_STARTED, publishedRevisionId: null, dueDate: null }),
    ];
    const p = productionProgress(eps);
    expect(p).toMatchObject({ total: 24, published: 7, inReview: 5, notUploaded: 12 });
  });
});

describe('commerce & finance', () => {
  it('a failed payment cannot create an entitlement', () => {
    expect(code(() => assertPurchaseGrantsEntitlement(PaymentStatus.FAILED))).toBe(
      'entitlement.payment_not_paid',
    );
  });

  it('free preview episodes are streamable without entitlement, others are not', () => {
    const edition = {
      status: EditionStatus.IN_PRODUCTION,
      publicationStatus: PublicationStatus.PUBLISHED,
      freePreviewEpisodes: 3,
      downloadsEnabled: true,
      priceAmount: 1_890_000,
    };
    const ep = (n: number) => ({ number: n, listenable: true, moderationStatus: ModerationStatus.VISIBLE });
    const base = { userId: 'u', edition, hasActiveEntitlement: false, isProductionMember: false };
    expect(decideStreamAccess({ ...base, episode: ep(2) }).allowed).toBe(true);
    expect(decideStreamAccess({ ...base, episode: ep(4) }).allowed).toBe(false);
    expect(decideStreamAccess({ ...base, hasActiveEntitlement: true, episode: ep(4) }).allowed).toBe(true);
  });

  const terms: RevenueShareTerms = {
    platformBps: 3000,
    narratorPoolBps: 4000,
    rightsHolderBps: 3000,
    narratorSplits: [
      { narratorId: 'ali', weightBps: 5000 },
      { narratorId: 'sara', weightBps: 5000 },
    ],
    rightsHolderPartyId: 'publisher',
    rightsHolderName: 'نشر نیلوفر',
    feePolicy: FeePolicy.DEDUCT_FROM_GROSS,
  };

  it('distribution is deterministic and sums to gross', () => {
    const d = distributeSale(1_890_001, 18_901, terms);
    const total = d.lines.reduce((a, l) => a + l.amount, 0);
    expect(total).toBe(1_890_001);
    expect(distributeSale(1_890_001, 18_901, terms)).toEqual(d);
  });

  it('historical sales use their snapshot, not current terms', () => {
    const snapshot = { ...terms };
    const sale = distributeSale(1_000_000, 0, snapshot);
    terms.platformBps = 5000; // the agreement changes later...
    terms.narratorPoolBps = 2000;
    expect(distributeSale(1_000_000, 0, snapshot)).toEqual(sale); // ...the old sale doesn't
  });

  it('refund reverses shares and nets narrator balance to zero', () => {
    const sale = distributeSale(1_000_000, 10_000, {
      ...terms,
      platformBps: 3000,
      narratorPoolBps: 4000,
    });
    const ledger = [...sale.lines, ...refundReversal(sale.lines)];
    expect(balanceOf(ledger, LedgerAccountType.NARRATOR, 'ali')).toBe(0);
    expect(balanceOf(ledger, LedgerAccountType.PLATFORM, null)).toBe(-10_000);
  });

  it('allocate never loses a rial', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(-100, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(-100);
  });
});
