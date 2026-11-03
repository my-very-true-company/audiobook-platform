import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource, EntityTarget, IsNull, ObjectLiteral } from 'typeorm';
import {
  AgreementStatus,
  ApplicationStatus,
  AudioAssetKind,
  AudioAssetStatus,
  BookRequestStatus,
  DEFAULT_DIMENSIONS,
  DEFAULT_SCORING,
  DirectionStatus,
  EditionNarratorStatus,
  EditionStatus,
  EntitlementSource,
  EntitlementStatus,
  EpisodeStatus,
  FeePolicy,
  FinalBrief,
  FollowTarget,
  ModerationStatus,
  NarratorCallStatus,
  NarratorProfileStatus,
  NotificationCategory,
  PaymentStatus,
  ProcessingJobStatus,
  ProposalKind,
  ProposalVoteValue,
  PublicationStatus,
  ReleaseMode,
  ReviewDecision,
  RevenueShareTerms,
  RevisionStatus,
  RightsAgreementStatus,
  RightsAgreementType,
  RightsStatus,
  TechnicalCheck,
  UserRole,
  UserStatus,
  aggregateRatings,
  allocate,
  distributeSale,
  equalNarratorSplits,
} from '@nava/domain';
import { ObjectStorage } from 'src/infrastructure/storage/storage.port';
import { User } from 'src/services/users/entities/user.entity';
import { NarratorProfile } from 'src/services/users/entities/narrator-profile.entity';
import { UserPreferences } from 'src/services/users/entities/user-preferences.entity';
import { Book } from 'src/services/books/entities/book.entity';
import {
  RightsAgreement,
  RightsHolder,
  RightsHolderType,
  RightsStatusChange,
} from 'src/services/books/entities/rights.entities';
import {
  BookRequest,
  DemandMilestone,
  RequestSupport,
  SupportStatus,
} from 'src/services/requests/entities/request.entities';
import {
  CreativeDirection,
  DirectionVote,
  ReferenceSample,
} from 'src/services/directions/entities/direction.entities';
import { CreativeProposal, ProposalVote } from 'src/services/proposals/entities/proposal.entities';
import { Edition, EditionNarrator } from 'src/services/editions/entities/edition.entities';
import {
  ApplicationSupport,
  EditorialEvaluation,
  NarratorApplication,
  NarratorCall,
  SelectionDecision,
  SelectionDecisionStatus,
} from 'src/services/casting/entities/casting.entities';
import { Episode, EpisodeRevision } from 'src/services/production/entities/production.entities';
import {
  AudioAsset,
  ProcessingJob,
  ProcessingJobKind,
} from 'src/services/media/entities/media.entities';
import {
  Entitlement,
  PaymentEvent,
  PaymentEventType,
  Purchase,
} from 'src/services/commerce/entities/commerce.entities';
import { LedgerEntry, RevenueAgreement } from 'src/services/finance/entities/finance.entities';
import {
  Bookmark,
  Comment,
  Follow,
  LibraryItem,
  ListeningDay,
  ListeningProgress,
  Rating,
} from 'src/services/engagement/entities/engagement.entities';
import { Notification } from 'src/services/notifications/entities/notification.entities';
import { bookSearchText } from 'src/services/books/books.service';
import { NarratorStatsService } from 'src/services/reputation/narrator-stats.service';
import { ProcessingRunner } from 'src/services/media/processing.runner';
import { CommentTarget } from '@nava/domain';
import {
  AUDITION_PITCHES,
  BOOKS,
  EPISODES_1984,
  EPISODE_MINUTES_1984,
  FIRST_NAMES,
  LAST_NAMES,
  LISTENERS,
  NARRATORS,
  PROPOSAL_TEXTS,
  RIGHTS_HOLDERS,
  STAFF,
} from './seed-data';
import { placeholderWav } from './seed-audio';

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const daysFromNow = (n: number) => new Date(Date.now() + n * DAY);
const id = () => randomUUID();

/** Deterministic pseudo-random (same mock data on every boot). */
let seedState = 42;
const rnd = () => {
  seedState = (seedState * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seedState / 2_147_483_648;
};
const rint = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
const pick = <T>(arr: readonly T[]) => arr[Math.floor(rnd() * arr.length)];

const SEED_AUDIO_KEY = 'seed/placeholder.wav';
const PRICE = 1_890_000; // IRR = 189,000 toman

const terms = (
  narratorIds: string[],
  holderId: string | null,
  holderName: string | null,
): RevenueShareTerms => ({
  platformBps: 3000,
  narratorPoolBps: 4000,
  rightsHolderBps: 3000,
  narratorSplits: equalNarratorSplits(narratorIds),
  rightsHolderPartyId: holderId,
  rightsHolderName: holderName,
  feePolicy: FeePolicy.DEDUCT_FROM_GROSS,
});

interface EditionSpec {
  book: string;
  title: string;
  summary: string;
  tags: string[];
  narrators: { key: string; role: string }[];
  status: EditionStatus;
  published: boolean;
  episodes: number;
  publishedEpisodes: number;
  minutes?: number[];
  titles?: string[];
  rating?: { avg: number; count: number };
  listeners: number;
  free?: number;
  brief?: FinalBrief;
  briefVoters?: number;
  ageDays: number;
}

/** Fills the in-memory database with data that mirrors the approved design. */
@Injectable()
export class MockSeeder {
  private readonly logger = new Logger('MockSeeder');
  private readonly users = new Map<string, string>(); // key → id
  private pool: string[] = [];
  private poolNarrators: string[] = [];
  private readonly books = new Map<string, Book>();
  private readonly holders = new Map<string, string>();
  private readonly editions = new Map<string, Edition>(); // `${book}:${title}` → edition
  private seedAssetCounter = 0;

  constructor(
    private readonly ds: DataSource,
    private readonly storage: ObjectStorage,
    private readonly stats: NarratorStatsService,
    private readonly runner: ProcessingRunner,
  ) {}

  private async ins<T extends ObjectLiteral>(
    entity: EntityTarget<T>,
    rows: Partial<T>[],
    chunk = 60,
  ) {
    for (let i = 0; i < rows.length; i += chunk) {
      await this.ds.manager.insert(entity, rows.slice(i, i + chunk) as never);
    }
  }

  async run() {
    const started = Date.now();
    seedState = 42;
    const seedWav = placeholderWav();
    await this.storage.put(SEED_AUDIO_KEY, seedWav, seedWav.length, 'audio/wav');
    await this.seedUsers();
    await this.seedCatalog();
    await this.seedScenarios();
    await this.seedPurchasesAndRevenue();
    await this.seedListening();
    await this.seedMaryam();
    await this.refreshCaches();
    // jobs seeded as queued are handed to the (already started) runner
    for (const job of await this.ds.manager.find(ProcessingJob, {
      where: { status: ProcessingJobStatus.QUEUED },
    }))
      this.runner.enqueue(job.id);
    this.logger.log(`mock data ready in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }

  // ------------------------------------------------------------------ users

  private async seedUsers() {
    const users: Partial<User>[] = [];
    const profiles: Partial<NarratorProfile>[] = [];
    const prefs: Partial<UserPreferences>[] = [];
    const add = (
      key: string,
      name: string,
      phone: string,
      roles: UserRole[],
      narrator: boolean,
      createdAt: Date,
    ) => {
      const uid = id();
      this.users.set(key, uid);
      users.push({
        id: uid,
        phone,
        displayName: name,
        roles: [UserRole.LISTENER, ...roles.filter((r) => r !== UserRole.LISTENER)],
        status: UserStatus.ACTIVE,
        narratorStatus: narrator ? NarratorProfileStatus.ACTIVE : NarratorProfileStatus.INACTIVE,
        moderationStatus: ModerationStatus.VISIBLE,
        createdAt,
        updatedAt: createdAt,
      });
      prefs.push({
        userId: uid,
        autoplayNext: true,
        resumeAcrossDevices: true,
        downloadOnWifiOnly: true,
        defaultSpeedPercent: 100,
      });
      return uid;
    };
    for (const s of STAFF)
      add(s.key, s.name, s.phone, s.roles as unknown as UserRole[], false, daysAgo(700));
    for (const n of NARRATORS) {
      const uid = add(n.key, n.name, n.phone, [], true, daysAgo(rint(300, 900)));
      profiles.push({
        userId: uid,
        bio: n.bio,
        headline: n.headline,
        city: n.city,
        tags: [...n.tags],
        experience: n.bio,
        identityVerified: true,
        identityVerifiedAt: daysAgo(200),
        platformVerified: n.verified,
        submittedAt: daysAgo(250),
        activatedAt: daysAgo(240),
        samples: [],
      });
    }
    for (const l of LISTENERS)
      add(l.key, l.name, l.phone, [], false, daysAgo(l.createdMonthsAgo * 30));
    prefs.find((p) => p.userId === this.users.get('maryam'))!.defaultSpeedPercent = 120;

    // community pool (supporters, voters, buyers, applicants)
    for (let i = 0; i < 4200; i++) {
      const name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
      const narrator = i < 140;
      const uid = add(
        `pool${i}`,
        name,
        `0915${String(1_000_000 + i).padStart(7, '0')}`,
        [],
        narrator,
        daysAgo(rint(5, 600)),
      );
      this.pool.push(uid);
      if (narrator) {
        this.poolNarrators.push(uid);
        profiles.push({
          userId: uid,
          bio: 'گویندهٔ کتاب صوتی',
          tags: [
            pick(['صدای بم', 'صدای گرم', 'صدای روشن']),
            pick(['رمان', 'کلاسیک جهان', 'ادبیات فارسی', 'نمایش رادیویی']),
          ],
          experience: 'تجربهٔ گویندگی و اجرای رادیویی',
          identityVerified: true,
          platformVerified: false,
          samples: [],
        });
      }
    }
    await this.ins(User, users);
    await this.ins(NarratorProfile, profiles);
    await this.ins(UserPreferences, prefs);
  }

  private u(key: string) {
    const v = this.users.get(key);
    if (!v) throw new Error(`seed: unknown user ${key}`);
    return v;
  }

  // ------------------------------------------------------------------ catalog

  private async seedCatalog() {
    const holders: Partial<RightsHolder>[] = RIGHTS_HOLDERS.map((h) => {
      const hid = id();
      this.holders.set(h.key, hid);
      return { id: hid, name: h.name, type: RightsHolderType.PUBLISHER, contact: null };
    });
    holders.push({
      id: id(),
      name: 'دفتر حقوق نشر بین‌الملل',
      type: RightsHolderType.AGENCY,
      contact: null,
    });
    await this.ins(RightsHolder, holders);

    const statusMap: Record<string, RightsStatus> = {
      licensed: RightsStatus.LICENSED,
      public_domain: RightsStatus.PUBLIC_DOMAIN,
      pending_review: RightsStatus.PENDING_REVIEW,
      unavailable: RightsStatus.UNAVAILABLE,
      eligible: RightsStatus.ELIGIBLE,
    };
    const books: Partial<Book>[] = [];
    const agreements: Partial<RightsAgreement>[] = [];
    const history: Partial<RightsStatusChange>[] = [];
    for (const b of BOOKS) {
      const bid = id();
      const publisher = b.publisher
        ? RIGHTS_HOLDERS.find((h) => h.key === b.publisher)!.name
        : null;
      const row: Partial<Book> = {
        id: bid,
        title: b.title,
        originalTitle: null,
        author: b.author,
        translator: b.translator ?? null,
        publisher,
        firstPublishedYear: b.year ?? null,
        localPublishedYear: b.localYear ?? null,
        description: b.description,
        coverUrl: null,
        coverTone: b.tone,
        isbn: null,
        externalIds: {},
        genres: b.genres,
        language: 'fa',
        rightsStatus: statusMap[b.rights],
        rightsNote: b.rightsNote ?? null,
        createdAt: daysAgo(400),
      };
      row.searchText = bookSearchText(row as Book);
      books.push(row);
      this.books.set(b.key, row as Book);
      history.push({
        bookId: bid,
        fromStatus: RightsStatus.UNKNOWN,
        toStatus: RightsStatus.PENDING_REVIEW,
        reason: 'بررسی اولیه',
        createdAt: daysAgo(380),
      });
      if (statusMap[b.rights] !== RightsStatus.PENDING_REVIEW) {
        history.push({
          bookId: bid,
          fromStatus: RightsStatus.PENDING_REVIEW,
          toStatus: statusMap[b.rights],
          reason: b.rights === 'unavailable' ? 'حقوق انحصاری ناشر دیگر' : 'توافق با صاحب اثر',
          createdAt: daysAgo(300),
        });
      }
      if (b.rights === 'licensed' || b.rights === 'public_domain') {
        agreements.push({
          bookId: bid,
          rightsHolderId: b.publisher ? this.holders.get(b.publisher)! : null,
          type:
            b.rights === 'public_domain'
              ? RightsAgreementType.PUBLIC_DOMAIN_DETERMINATION
              : RightsAgreementType.PUBLISHER_LICENSE,
          status: RightsAgreementStatus.ACTIVE,
          startsAt: daysAgo(300),
          endsAt: b.rights === 'licensed' ? daysFromNow(1500) : null,
          allowsAudioProduction: true,
          allowsSale: true,
          allowsDownload: true,
          maxEditions: null,
          documentRef: `LGL-${1400 + agreements.length}`,
        });
      }
    }
    await this.ins(Book, books);
    await this.ins(RightsAgreement, agreements);
    await this.ins(RightsStatusChange, history);
  }

  // ------------------------------------------------------------------ helpers

  private async asset(
    kind: AudioAssetKind,
    ownerId: string | null,
    durationSec: number,
    sourceAssetId: string | null = null,
  ) {
    const aid = id();
    this.seedAssetCounter++;
    await this.ins(AudioAsset, [
      {
        id: aid,
        kind,
        status: AudioAssetStatus.READY,
        ownerId,
        sourceAssetId,
        storageKey: SEED_AUDIO_KEY,
        originalFilename: kind === AudioAssetKind.ORIGINAL_UPLOAD ? 'master.wav' : null,
        contentType: 'audio/wav',
        sizeBytes: 529_244,
        durationSec,
        sampleRate: kind === AudioAssetKind.ORIGINAL_UPLOAD ? 48_000 : 22_050,
        bitDepth: kind === AudioAssetKind.ORIGINAL_UPLOAD ? 24 : 16,
        loudnessLufs: -19,
      },
    ]);
    return aid;
  }

  /** An uploaded original plus its streaming rendition (what auditions/samples play). */
  private async playable(kind: AudioAssetKind, ownerId: string, durationSec: number) {
    const original = await this.asset(kind, ownerId, durationSec);
    await this.asset(AudioAssetKind.STREAM_HQ, ownerId, durationSec, original);
    return original;
  }

  private async request(
    bookKey: string,
    status: BookRequestStatus,
    supporters: number,
    target: number,
    createdDaysAgo: number,
    opts: { editionId?: string; offset?: number } = {},
  ) {
    const book = this.books.get(bookKey)!;
    const rid = id();
    await this.ins(BookRequest, [
      {
        id: rid,
        bookId: book.id,
        status,
        supporterCount: supporters,
        demandTarget: target,
        createdById: this.pool[0],
        editionId: opts.editionId ?? null,
        statusChangedAt: daysAgo(Math.max(1, createdDaysAgo - 30)),
        createdAt: daysAgo(createdDaysAgo),
      },
    ]);
    const offset = opts.offset ?? 0;
    const supports: Partial<RequestSupport>[] = [];
    const follows: Partial<Follow>[] = [];
    for (let i = 0; i < supporters; i++) {
      const uid = this.pool[(offset + i) % this.pool.length];
      const created = daysAgo(
        Math.max(
          0,
          Math.floor(createdDaysAgo * (1 - i / supporters)) - (i > supporters - 40 ? 0 : 0),
        ),
      );
      supports.push({
        requestId: rid,
        userId: uid,
        status: SupportStatus.ACTIVE,
        createdAt: created,
        updatedAt: created,
      });
      follows.push({
        userId: uid,
        targetType: FollowTarget.BOOK_REQUEST,
        targetId: rid,
        createdAt: created,
      });
    }
    await this.ins(RequestSupport, supports);
    await this.ins(Follow, follows);
    const milestones = [100, 250, 500, 1000, 1500, 2000, 2500, target].filter(
      (m, i, a) => a.indexOf(m) === i && m <= supporters,
    );
    await this.ins(
      DemandMilestone,
      milestones.map((m) => ({
        requestId: rid,
        threshold: m,
        isTarget: m === target,
        createdAt: daysAgo(Math.floor(createdDaysAgo * (1 - m / Math.max(supporters, 1)))),
      })),
    );
    return rid;
  }

  /** Creates a direction with votes that reproduce given percentages. */
  private async direction(
    requestId: string,
    bookKey: string,
    status: DirectionStatus,
    voters: number,
    percents: Record<string, Record<string, number>>,
    opts: { closesAt?: Date; brief?: FinalBrief; finalizedDaysAgo?: number; offset?: number } = {},
  ) {
    const did = id();
    await this.ins(CreativeDirection, [
      {
        id: did,
        requestId,
        bookId: this.books.get(bookKey)!.id,
        status,
        opensAt: status === DirectionStatus.COLLECTING ? null : daysAgo(20),
        closesAt: opts.closesAt ?? null,
        dimensions: DEFAULT_DIMENSIONS.map((d) => ({ ...d, options: [...d.options] })),
        voterCount: voters,
        finalBrief: opts.brief ?? null,
        finalizedAt: opts.finalizedDaysAgo !== undefined ? daysAgo(opts.finalizedDaysAgo) : null,
        finalizedById: opts.brief ? this.u('editor') : null,
      },
    ]);
    const votes: Partial<DirectionVote>[] = [];
    const offset = opts.offset ?? 0;
    for (const dim of DEFAULT_DIMENSIONS) {
      const p = percents[dim.key];
      if (!p) continue;
      const keys = Object.keys(p);
      const counts = allocate(
        voters,
        keys.map((k) => p[k]),
      );
      let cursor = 0;
      keys.forEach((k, i) => {
        for (let j = 0; j < counts[i]; j++) {
          votes.push({
            directionId: did,
            userId: this.pool[(offset + cursor++) % this.pool.length],
            dimensionKey: dim.key,
            optionKey: k,
          });
        }
      });
    }
    await this.ins(DirectionVote, votes);
    return did;
  }

  private async proposal(
    directionId: string,
    requestId: string,
    bookKey: string,
    authorId: string,
    text: string,
    tags: string[],
    support: number,
    oppose: number,
    opts: {
      kind?: ProposalKind;
      choices?: Record<string, string>;
      approach?: Record<string, string>;
      title?: string;
      comments?: number;
      included?: boolean;
      ageDays?: number;
    } = {},
  ) {
    const pid = id();
    await this.ins(CreativeProposal, [
      {
        id: pid,
        directionId,
        requestId,
        bookId: this.books.get(bookKey)!.id,
        authorId,
        kind: opts.kind ?? ProposalKind.COMMUNITY,
        title: opts.title ?? (text.length > 60 ? `${text.slice(0, 57)}…` : text),
        description: text,
        approach: opts.approach ?? {},
        optionChoices: opts.choices ?? {},
        tags,
        supportCount: support,
        opposeCount: oppose,
        commentCount: opts.comments ?? 0,
        includedInBrief: opts.included ?? false,
        createdAt: daysAgo(opts.ageDays ?? rint(1, 14)),
      },
    ]);
    if (opts.kind !== ProposalKind.NARRATOR) {
      const votes: Partial<ProposalVote>[] = [];
      const start = rint(0, 2000);
      for (let i = 0; i < support + oppose; i++) {
        const uid = this.pool[(start + i) % this.pool.length];
        if (uid === authorId) continue;
        votes.push({
          proposalId: pid,
          userId: uid,
          value: i < support ? ProposalVoteValue.SUPPORT : ProposalVoteValue.OPPOSE,
        });
      }
      await this.ins(ProposalVote, votes);
    }
    return pid;
  }

  private async edition(spec: EditionSpec, requestId: string | null, directionId: string | null) {
    const book = this.books.get(spec.book)!;
    const eid = id();
    const narratorIds = spec.narrators.map((n) => this.u(n.key));
    const producing = [
      EditionStatus.IN_PRODUCTION,
      EditionStatus.UNDER_REVIEW,
      EditionStatus.COMPLETED,
    ].includes(spec.status);
    const row: Partial<Edition> = {
      id: eid,
      bookId: book.id,
      requestId,
      directionId,
      title: spec.title,
      summary: spec.summary,
      tags: spec.tags,
      status: spec.status,
      publicationStatus: spec.published
        ? PublicationStatus.PUBLISHED
        : PublicationStatus.UNPUBLISHED,
      releaseMode: ReleaseMode.EPISODIC,
      minEpisodesForRelease: 1,
      creativeBrief: spec.brief ?? null,
      briefVoterCount: spec.briefVoters ?? 0,
      priceAmount: producing || spec.status === EditionStatus.READY_FOR_PRODUCTION ? PRICE : 0,
      currency: 'IRR',
      freePreviewEpisodes: spec.free ?? 3,
      purchasable: producing || spec.status === EditionStatus.READY_FOR_PRODUCTION,
      downloadsEnabled: true,
      plannedEpisodeCount: spec.episodes,
      estimatedDurationSec:
        (spec.minutes ?? []).reduce((a, m) => a + m * 60, 0) || spec.episodes * 40 * 60,
      productionDeadline:
        spec.status === EditionStatus.IN_PRODUCTION ||
        spec.status === EditionStatus.READY_FOR_PRODUCTION
          ? daysFromNow(110)
          : null,
      releaseSchedule: { cadence: 'weekly', weekday: 2 },
      qualityReviewerId: this.u('reviewer'),
      listenerCount: spec.listeners,
      publishedAt: spec.published ? daysAgo(spec.ageDays - 10) : null,
      productionStartedAt: producing ? daysAgo(spec.ageDays) : null,
      completedAt:
        spec.status === EditionStatus.COMPLETED ? daysAgo(Math.max(1, spec.ageDays - 60)) : null,
      createdById: this.u('editor'),
      createdAt: daysAgo(spec.ageDays + 60),
    };
    await this.ins(Edition, [row]);
    this.editions.set(`${spec.book}:${spec.title}`, row as Edition);
    await this.ins(
      EditionNarrator,
      spec.narrators.map((n, i) => ({
        editionId: eid,
        userId: this.u(n.key),
        role: n.role,
        status: EditionNarratorStatus.ACTIVE,
        sortOrder: i,
      })),
    );
    if (spec.status !== EditionStatus.DRAFT && spec.status !== EditionStatus.SELECTION) {
      const holderKey = BOOKS.find((b) => b.key === spec.book)!.publisher;
      await this.ins(RevenueAgreement, [
        {
          editionId: eid,
          version: 1,
          status: AgreementStatus.ACTIVE,
          terms: terms(
            narratorIds,
            holderKey ? this.holders.get(holderKey)! : null,
            book.publisher ?? book.author,
          ),
          activatedAt: daysAgo(spec.ageDays + 5),
          signedAt: daysAgo(spec.ageDays + 5),
          createdById: this.u('finance'),
        },
      ]);
    }
    if (
      spec.episodes > 0 &&
      spec.status !== EditionStatus.DRAFT &&
      spec.status !== EditionStatus.SELECTION
    ) {
      await this.episodes(eid, spec, narratorIds);
    }
    if (spec.rating) await this.ratings(eid, book.id, spec.rating.avg, spec.rating.count);
    return row as Edition;
  }

  private async episodes(editionId: string, spec: EditionSpec, narratorIds: string[]) {
    const eps: Partial<Episode>[] = [];
    const revs: Partial<EpisodeRevision>[] = [];
    for (let n = 1; n <= spec.episodes; n++) {
      const epId = id();
      const minutes = spec.minutes?.[n - 1] ?? rint(28, 55);
      const published = n <= spec.publishedEpisodes;
      let revisionId: string | null = null;
      if (published) {
        const original = await this.asset(
          AudioAssetKind.ORIGINAL_UPLOAD,
          narratorIds[0],
          minutes * 60,
        );
        const master = await this.asset(
          AudioAssetKind.PROCESSED_MASTER,
          narratorIds[0],
          minutes * 60,
          original,
        );
        const hq = await this.asset(
          AudioAssetKind.STREAM_HQ,
          narratorIds[0],
          minutes * 60,
          original,
        );
        const lq = await this.asset(
          AudioAssetKind.STREAM_LQ,
          narratorIds[0],
          minutes * 60,
          original,
        );
        revisionId = id();
        const submitted = daysAgo(spec.ageDays - n * 7);
        revs.push({
          id: revisionId,
          episodeId: epId,
          revisionNumber: 1,
          status: RevisionStatus.PUBLISHED,
          uploadedById: narratorIds[0],
          originalAssetId: original,
          masterAssetId: master,
          streamHqAssetId: hq,
          streamLqAssetId: lq,
          narratorIds,
          processingReport: {
            loudnessBefore: -16.4,
            loudnessAfter: -19,
            durationSec: minutes * 60,
            sampleRate: 48_000,
            bitDepth: 24,
            format: 'wav',
            findings: [],
          },
          submittedAt: submitted,
          reviewedById: this.u('reviewer'),
          reviewedAt: submitted,
          reviewDecision: ReviewDecision.APPROVE,
          publishedAt: submitted,
        });
      }
      eps.push({
        id: epId,
        editionId,
        number: n,
        title: spec.titles?.[n - 1] ?? `فصل ${n}`,
        sourceLabel: null,
        status: published ? EpisodeStatus.PUBLISHED : EpisodeStatus.NOT_STARTED,
        dueDate: published
          ? daysAgo(spec.ageDays - n * 7 - 2)
          : daysFromNow((n - spec.publishedEpisodes) * 7 + 3),
        scheduledPublishAt: published ? null : daysFromNow((n - spec.publishedEpisodes) * 7 + 10),
        assignedNarratorIds: [],
        publishedRevisionId: revisionId,
        activeRevisionId: revisionId,
        durationSec: minutes * 60,
        markers: published ? [{ atSec: 0, label: 'آغاز' }] : [],
        publishedAt: published ? daysAgo(Math.max(0, spec.ageDays - n * 7)) : null,
        listenerCount: published ? Math.round(spec.listeners * Math.pow(0.93, n - 1)) : 0,
      });
    }
    await this.ins(Episode, eps);
    await this.ins(EpisodeRevision, revs);
  }

  /** Ratings rows whose aggregate reproduces the design's average. */
  private async ratings(editionId: string, bookId: string, avg: number, count: number) {
    const rows: Partial<Rating>[] = [];
    const start = rint(0, 3000);
    // a small tail of 3/2/1 stars; 5s and 4s are balanced so the mean equals `avg` exactly
    const n3 = Math.round(count * 0.03);
    const n2 = Math.round(count * 0.01);
    const n1 = Math.round(count * 0.005);
    const rest = count - n3 - n2 - n1;
    const n5 = Math.max(
      0,
      Math.min(rest, Math.round(avg * count - (3 * n3 + 2 * n2 + n1) - 4 * rest)),
    );
    const scores = [
      ...Array(n5).fill(5),
      ...Array(rest - n5).fill(4),
      ...Array(n3).fill(3),
      ...Array(n2).fill(2),
      ...Array(n1).fill(1),
    ] as number[];
    for (let i = 0; i < count; i++) {
      const score = scores[i];
      rows.push({
        editionId,
        bookId,
        userId: this.pool[(start + i) % this.pool.length],
        score,
        criteria: {
          audio_quality: Math.min(5, score + (rnd() < 0.3 ? 0 : 0)),
          faithfulness: Math.max(1, score - (rnd() < 0.3 ? 0.5 : 0)),
          characters: score,
          pronunciation: Math.max(1, score - (rnd() < 0.4 ? 0.5 : 0)),
          brief_fit: score,
        },
        createdAt: daysAgo(rint(1, 200)),
      });
    }
    await this.ins(Rating, rows, 80);
  }

  // ------------------------------------------------------------------ scenarios

  private async seedScenarios() {
    const crimeBrief: FinalBrief = {
      summary: 'اجرای نمایشی، تک‌گوینده و روایت آهسته؛ طراحی صوتی محدود.',
      items: [
        { dimensionKey: 'voice', label: 'صدا', value: 'گویندهٔ مرد', optionKeys: ['male'] },
        {
          dimensionKey: 'performance',
          label: 'اجرا',
          value: 'اجرای نمایشی',
          optionKeys: ['dramatic'],
        },
        { dimensionKey: 'pacing', label: 'سرعت', value: 'روایت آهسته', optionKeys: ['slow'] },
        {
          dimensionKey: 'narrator_count',
          label: 'گوینده',
          value: 'تک‌گوینده',
          optionKeys: ['single'],
        },
        {
          dimensionKey: 'music',
          label: 'صدا و موسیقی',
          value: 'طراحی صوتی محدود',
          optionKeys: ['limited', 'none'],
        },
      ],
      selectedProposalId: null,
    };

    // ---------- جنایت و مکافات: two published editions + one in casting
    const crimeOld = await this.request('crime', BookRequestStatus.FULFILLED, 1200, 1000, 500, {
      offset: 0,
    });
    const crimeOldDir = await this.direction(
      crimeOld,
      'crime',
      DirectionStatus.FINALIZED,
      1200,
      {
        voice: { male: 70, female: 22, any: 8 },
        performance: { dramatic: 66, literary: 24, emotional: 6, neutral: 4 },
        atmosphere: { dark: 48, cinematic: 40, minimal: 8, natural: 4 },
      },
      { finalizedDaysAgo: 420 },
    );
    const crimeCinematic = await this.edition(
      {
        book: 'crime',
        title: 'نسخهٔ سینمایی',
        summary:
          'اجرای نمایشی و تاریک با دو گوینده و طراحی صوتی سینمایی؛ بر اساس ترجیح ۱٬۲۰۰ شنونده.',
        tags: ['طراحی صوتی سینمایی', 'روایت آهسته', 'دو گوینده'],
        narrators: [
          { key: 'ali', role: 'راوی و راسکولنیکف' },
          { key: 'sara', role: 'سونیا و صداهای زن' },
        ],
        status: EditionStatus.COMPLETED,
        published: true,
        episodes: 24,
        publishedEpisodes: 24,
        rating: { avg: 4.8, count: 2310 },
        listeners: 12_000,
        briefVoters: 1200,
        brief: {
          summary: 'اجرای نمایشی و تاریک با دو گوینده و طراحی صوتی سینمایی.',
          items: [
            {
              dimensionKey: 'atmosphere',
              label: 'فضا',
              value: 'تاریک و سینمایی',
              optionKeys: ['dark', 'cinematic'],
            },
          ],
          selectedProposalId: null,
        },
        ageDays: 380,
      },
      crimeOld,
      crimeOldDir,
    );
    await this.ds.manager.update(BookRequest, crimeOld, { editionId: crimeCinematic.id });

    const crimeLit = await this.request('crime', BookRequestStatus.FULFILLED, 840, 800, 300, {
      offset: 1300,
    });
    const crimeLitDir = await this.direction(
      crimeLit,
      'crime',
      DirectionStatus.FINALIZED,
      800,
      { performance: { literary: 70, dramatic: 20, neutral: 10 } },
      { finalizedDaysAgo: 250 },
    );
    const crimeLiterary = await this.edition(
      {
        book: 'crime',
        title: 'نسخهٔ ادبی',
        summary:
          'روایتی آرام، مینیمال و وفادار به متن؛ یک گوینده، بدون موسیقی، با تأکید بر نثر مترجم.',
        tags: ['بدون موسیقی', 'اجرای ادبی', 'تک‌گوینده'],
        narrators: [{ key: 'reza', role: 'راوی' }],
        status: EditionStatus.IN_PRODUCTION,
        published: true,
        episodes: 38,
        publishedEpisodes: 18,
        rating: { avg: 4.6, count: 840 },
        listeners: 4_100,
        ageDays: 160,
      },
      crimeLit,
      crimeLitDir,
    );
    await this.ds.manager.update(BookRequest, crimeLit, { editionId: crimeLiterary.id });

    // the next edition: demand → direction → casting (open)
    const crimeNext = await this.request(
      'crime',
      BookRequestStatus.NARRATOR_SELECTION,
      1842,
      1000,
      120,
      { offset: 2000 },
    );
    const crimeNextDir = await this.direction(
      crimeNext,
      'crime',
      DirectionStatus.FINALIZED,
      1204,
      {
        voice: { male: 68, female: 24, any: 8 },
        performance: { dramatic: 61, literary: 27, neutral: 12 },
        pacing: { slow: 74, normal: 21, fast: 5 },
        narrator_count: { multiple: 57, single: 43 },
        music: { limited: 82, none: 12, cinematic: 6 },
        atmosphere: { minimal: 44, dark: 38, cinematic: 12, natural: 6 },
      },
      { brief: crimeBrief, finalizedDaysAgo: 18, offset: 2000 },
    );
    const nedaProp = await this.proposal(
      crimeNextDir,
      crimeNext,
      'crime',
      this.u('neda'),
      '«پیشنهاد می‌کنم این کتاب با یک گویندهٔ مرد، اجرای سینمایی و طراحی صوتی بسیار محدود تولید شود؛ سکوت‌ها باید به اندازهٔ کلمات شنیده شوند.»',
      ['گویندهٔ مرد', 'اجرای سینمایی', 'طراحی صوتی محدود'],
      412,
      31,
      { comments: 18, included: true, ageDays: 3 },
    );
    await this.proposal(
      crimeNextDir,
      crimeNext,
      'crime',
      this.u('kaveh'),
      '«دیالوگ‌های پورفیری و راسکولنیکف با دو صدای متفاوت اجرا شود، اما راوی یکی باشد. موسیقی فقط در گذار بین بخش‌ها.»',
      ['راوی واحد', 'دو صدا برای دیالوگ', 'موسیقی گذار'],
      236,
      22,
      { comments: 9, ageDays: 7 },
    );
    for (let i = 0; i < 10; i++) {
      await this.proposal(
        crimeNextDir,
        crimeNext,
        'crime',
        this.pool[100 + i],
        pick(PROPOSAL_TEXTS),
        [pick(['روایت آهسته', 'تک‌گوینده', 'فضای تاریک'])],
        rint(5, 120),
        rint(0, 20),
      );
    }
    crimeBrief.selectedProposalId = nedaProp;
    const crimeDramatic = await this.edition(
      {
        book: 'crime',
        title: 'نسخهٔ نمایشی',
        summary: 'در حال شکل‌گیری: جامعه اجرای نمایشی، تک‌گوینده و روایت آهسته را ترجیح داده است.',
        tags: ['اجرای نمایشی', 'تک‌گوینده', 'روایت آهسته'],
        narrators: [],
        status: EditionStatus.SELECTION,
        published: false,
        episodes: 0,
        publishedEpisodes: 0,
        listeners: 0,
        brief: crimeBrief,
        briefVoters: 1204,
        ageDays: 30,
      },
      crimeNext,
      crimeNextDir,
    );
    await this.ds.manager.update(BookRequest, crimeNext, { editionId: crimeDramatic.id });
    const crimeCall = await this.call(crimeDramatic, crimeNextDir, crimeNext, 'crime', {
      slots: 3,
      closesInDays: 8,
      total: 127,
      competing: 42,
      named: [
        {
          key: 'ali',
          support: 326,
          pitch:
            '«راسکولنیکف را با صدایی خسته و درونی روایت می‌کنم؛ تب و هذیان او در ریتم جمله‌ها شنیده می‌شود، نه در فریاد.»',
          tags: ['صدای بم', 'رمان روسی'],
          choices: {
            voice: 'male',
            performance: 'dramatic',
            pacing: 'slow',
            narrator_count: 'single',
            music: 'none',
          },
        },
        {
          key: 'hamed',
          support: 287,
          pitch:
            '«متن را مثل یک اعتراف می‌خوانم؛ نزدیک به میکروفون، آهسته و بدون اغراق. سکوت، مهم‌ترین ابزار این اجراست.»',
          tags: ['صدای گرم', 'رمان روان‌شناختی', 'اجرای مینیمال'],
          choices: {
            voice: 'male',
            performance: 'literary',
            pacing: 'slow',
            narrator_count: 'single',
            music: 'none',
          },
        },
        {
          key: 'kaveh',
          support: 198,
          pitch:
            '«اجرای چندلایه با تغییر رنگ صدا برای هر شخصیت؛ پورفیری آرام و سرد، راسکولنیکف بی‌قرار و شتاب‌زده.»',
          tags: ['صدای روشن', 'نمایش رادیویی', 'شخصیت‌پردازی'],
          choices: {
            voice: 'male',
            performance: 'dramatic',
            pacing: 'normal',
            narrator_count: 'single',
            music: 'limited',
          },
        },
        {
          key: 'reza',
          support: 142,
          pitch: '«وفاداری کامل به نثر مهری آهی؛ لحن ادبی با کمی رنگ نمایشی در دیالوگ‌ها.»',
          tags: ['ترجمهٔ کلاسیک', 'اجرای ادبی'],
          choices: {
            voice: 'male',
            performance: 'literary',
            pacing: 'normal',
            narrator_count: 'single',
            music: 'none',
          },
        },
        {
          key: 'behrad',
          support: 64,
          pitch:
            '«تجربهٔ ده‌سالهٔ تئاتر؛ راسکولنیکف را با انرژی صحنه و تنفس‌های شنیدنی اجرا می‌کنم.»',
          tags: ['گویندهٔ تازه', 'تئاتر'],
          choices: {
            voice: 'male',
            performance: 'dramatic',
            pacing: 'normal',
            narrator_count: 'single',
            music: 'limited',
          },
        },
      ],
      auditionText:
        '«در یکی از روزهای بسیار گرم اوایل ژوئیه، نزدیک غروب، جوانی از اتاقک زیرشیروانی‌اش بیرون آمد…»',
      auditionTextRef: 'فصل ۱، صفحهٔ ۱۲',
    });
    // comments on Ali's audition (context: narrator application)
    const aliApp = crimeCall.apps.get('ali')!;
    await this.ins(Comment, [
      {
        target: CommentTarget.NARRATOR_APPLICATION,
        applicationId: aliApp,
        authorId: this.u('mina'),
        body: 'مکث قبل از «او تصمیمش را گرفته بود» عالی بود. دقیقاً همان چیزی که در شرح جامعه خواسته بودیم.',
        likeCount: 24,
        createdAt: daysAgo(0.1),
      },
      {
        target: CommentTarget.NARRATOR_APPLICATION,
        applicationId: aliApp,
        authorId: this.u('hamed'),
        body: 'برای کل کتاب کمی کند نیست؟ شاید در فصل‌های پرتنش بهتر باشد ریتم تندتر شود.',
        likeCount: 9,
        createdAt: daysAgo(1),
      },
      ...Array.from({ length: 16 }, () => ({
        target: CommentTarget.NARRATOR_APPLICATION,
        applicationId: aliApp,
        authorId: pick(this.pool),
        body: pick([
          'اجرای خیلی خوبی بود.',
          'صدای راوی دقیقاً همان چیزی است که تصور می‌کردم.',
          'کمی سریع‌تر هم خوب بود.',
          'از این آزمون حمایت کردم.',
        ]),
        likeCount: rint(0, 6),
        createdAt: daysAgo(rint(1, 6)),
      })),
    ] as Partial<Comment>[]);
    await this.ds.manager.update(NarratorApplication, aliApp, { commentCount: 18 });

    // reviews with text on the cinematic & literary editions
    await this.reviewText(
      crimeCinematic.id,
      crimeCinematic.bookId,
      'mina',
      5,
      'صحنهٔ اعتراف در فصل هشتم با سکوت‌های طولانی و صدای باران، از بهترین تجربه‌های شنیداری‌ام بود. صدای سارا مرادی برای سونیا بی‌نقص است.',
      2,
    );
    await this.reviewText(
      crimeLiterary.id,
      crimeLiterary.bookId,
      'hamid',
      4.5,
      'برای کسی که متن را خوانده، این نسخه وفادارترین است. سرعت روایت کمی کند است اما با سرعت ۱٫۲ عالی می‌شود.',
      7,
    );

    // ---------- ۱۹۸۴: cinematic edition in production (weekly release), literary completed
    const r1984 = await this.request('1984', BookRequestStatus.FULFILLED, 2100, 1500, 260, {
      offset: 400,
    });
    const d1984 = await this.direction(
      r1984,
      '1984',
      DirectionStatus.FINALIZED,
      2100,
      {
        voice: { male: 52, female: 18, any: 30 },
        narrator_count: { multiple: 64, single: 36 },
        atmosphere: { dark: 58, cinematic: 30, minimal: 8, natural: 4 },
      },
      { finalizedDaysAgo: 200 },
    );
    const brief1984: FinalBrief = {
      summary:
        'اجرایی تاریک و سینمایی با دو گوینده: راوی با صدایی سرد و کنترل‌شده، و جولیا با صدایی زنده و گرم.',
      items: [
        {
          dimensionKey: 'voice',
          label: 'صدا',
          value: 'یک راوی مرد، یک گویندهٔ زن',
          optionKeys: ['male'],
        },
        {
          dimensionKey: 'performance',
          label: 'اجرا',
          value: 'نمایشی، سرد و کنترل‌شده',
          optionKeys: ['dramatic'],
        },
        {
          dimensionKey: 'pacing',
          label: 'سرعت',
          value: 'معمولی رو به آهسته',
          optionKeys: ['normal', 'slow'],
        },
        {
          dimensionKey: 'atmosphere',
          label: 'فضا',
          value: 'تاریک و سینمایی',
          optionKeys: ['dark', 'cinematic'],
        },
        {
          dimensionKey: 'music',
          label: 'صدا و موسیقی',
          value: 'طراحی صوتی محدود، بدون موسیقی متن',
          optionKeys: ['limited', 'none'],
        },
      ],
      selectedProposalId: null,
    };
    const ed1984 = await this.edition(
      {
        book: '1984',
        title: 'نسخهٔ سینمایی',
        summary:
          'اجرایی تاریک و سینمایی با دو گوینده: راوی با صدایی سرد و کنترل‌شده، و جولیا با صدایی زنده و گرم. طراحی صوتی محدود؛ صدای تله‌اسکرین‌ها و همهمهٔ وزارتخانه‌ها فضا را می‌سازد.',
        tags: ['نسخهٔ سینمایی', 'دو گوینده', 'فضای تاریک'],
        narrators: [
          { key: 'ali', role: 'راوی و وینستون' },
          { key: 'sara', role: 'جولیا و صداهای زن' },
        ],
        status: EditionStatus.IN_PRODUCTION,
        published: true,
        episodes: 24,
        publishedEpisodes: 7,
        minutes: EPISODE_MINUTES_1984,
        titles: EPISODES_1984,
        rating: { avg: 4.7, count: 912 },
        listeners: 8_400,
        brief: brief1984,
        briefVoters: 2100,
        ageDays: 70,
      },
      r1984,
      d1984,
    );
    await this.ds.manager.update(BookRequest, r1984, { editionId: ed1984.id });
    await this.inFlight1984(ed1984);

    const r1984b = await this.request('1984', BookRequestStatus.FULFILLED, 900, 800, 600, {
      offset: 3000,
    });
    const d1984b = await this.direction(
      r1984b,
      '1984',
      DirectionStatus.FINALIZED,
      700,
      { narrator_count: { single: 80, multiple: 20 } },
      { finalizedDaysAgo: 560 },
    );
    const lit1984 = await this.edition(
      {
        book: '1984',
        title: 'نسخهٔ ادبی',
        summary: 'روایت ادبی و وفادار به ترجمه با یک گوینده.',
        tags: ['اجرای ادبی', 'تک‌گوینده'],
        narrators: [{ key: 'kaveh', role: 'راوی' }],
        status: EditionStatus.COMPLETED,
        published: true,
        episodes: 22,
        publishedEpisodes: 22,
        rating: { avg: 4.9, count: 610 },
        listeners: 9_800,
        ageDays: 520,
      },
      r1984b,
      d1984b,
    );
    await this.ds.manager.update(BookRequest, r1984b, { editionId: lit1984.id });
    // a third interpretation is being shaped by the community (no edition yet)
    const r1984c = await this.request('1984', BookRequestStatus.DIRECTION_ACTIVE, 1150, 1000, 40, {
      offset: 3500,
    });
    await this.direction(
      r1984c,
      '1984',
      DirectionStatus.ACTIVE,
      640,
      {
        voice: { any: 45, male: 30, female: 25 },
        performance: { emotional: 48, dramatic: 32, literary: 20 },
        pacing: { normal: 60, fast: 30, slow: 10 },
      },
      { closesAt: daysFromNow(9), offset: 3500 },
    );

    // ---------- classics with completed editions
    await this.simpleEdition(
      'pride',
      'نسخهٔ کلاسیک',
      'روایتی کلاسیک و گرم با یک گوینده.',
      ['اجرای ادبی', 'تک‌گوینده'],
      [{ key: 'neda', role: 'راوی' }],
      18,
      { avg: 4.4, count: 420 },
      5200,
      420,
    );
    const metamorphosis = await this.simpleEdition(
      'metamorphosis',
      'نسخهٔ نمایشی',
      'اجرای نمایشی خانوادهٔ زامزا با طراحی صوتی محدود.',
      ['اجرای نمایشی', 'تک‌گوینده'],
      [{ key: 'ali', role: 'راوی و گرگور' }],
      8,
      { avg: 4.8, count: 760 },
      21_000,
      300,
    );
    await this.simpleEdition(
      'metamorphosis',
      'نسخهٔ ادبی',
      'روایتی ادبی و آرام.',
      ['اجرای ادبی'],
      [{ key: 'reza', role: 'راوی' }],
      8,
      { avg: 4.6, count: 210 },
      4_300,
      480,
    );
    await this.simpleEdition(
      'stranger',
      'نسخهٔ مینیمال',
      'سردی صدای مورسو بی‌آنکه بی‌روح شود.',
      ['اجرای مینیمال', 'تک‌گوینده', 'روایت سرد'],
      [{ key: 'ali', role: 'راوی (مورسو)' }],
      12,
      { avg: 4.7, count: 540 },
      9_100,
      350,
    );
    await this.simpleEdition(
      'forty',
      'نسخهٔ احساسی',
      'دو روایت، دو صدا؛ اجرای احساسی و گرم.',
      ['اجرای احساسی', 'دو گوینده'],
      [
        { key: 'sara', role: 'اللا' },
        { key: 'kaveh', role: 'شمس و مولانا' },
      ],
      30,
      { avg: 4.5, count: 1_120 },
      15_400,
      260,
    );
    await this.simpleEdition(
      'blindowl',
      'نسخهٔ کلاسیک',
      'روایت درونی و کابوس‌وار.',
      ['اجرای مینیمال', 'تک‌گوینده'],
      [{ key: 'hamed', role: 'راوی' }],
      2,
      { avg: 4.6, count: 380 },
      6_200,
      410,
    );
    await this.simpleEdition(
      'prince',
      'نسخهٔ کودک و نوجوان',
      'روایت گرم و قصه‌گو برای همهٔ سنین.',
      ['کودک و نوجوان', 'تک‌گوینده'],
      [{ key: 'neda', role: 'راوی' }],
      27,
      { avg: 4.9, count: 1_480 },
      18_000,
      330,
    );
    await this.simpleEdition(
      'prince',
      'نسخهٔ شاعرانه',
      'اجرایی شاعرانه و آرام.',
      ['اجرای ادبی'],
      [{ key: 'reza', role: 'راوی' }],
      27,
      { avg: 4.8, count: 300 },
      3_900,
      540,
    );
    await this.simpleEdition(
      'prince',
      'نسخهٔ نمایشی',
      'نمایش رادیویی با دو صدا.',
      ['اجرای نمایشی', 'دو گوینده'],
      [
        { key: 'sara', role: 'شازده کوچولو' },
        { key: 'kaveh', role: 'خلبان' },
      ],
      27,
      { avg: 4.7, count: 260 },
      3_200,
      470,
    );
    await this.reviewText(
      metamorphosis.id,
      metamorphosis.bookId,
      'kaveh',
      4.5,
      'اجرای خانوادهٔ زامزا عالی بود؛ فقط کاش موسیقی پایان فصل‌ها کوتاه‌تر بود.',
      9,
    );
    const stranger = this.editions.get('stranger:نسخهٔ مینیمال')!;
    await this.reviewText(
      stranger.id,
      stranger.bookId,
      'mina',
      5,
      'سردی صدای مورسو را بی‌آنکه بی‌روح شود منتقل کرده. یکی از بهترین اجراهایی که شنیده‌ام.',
      12,
    );
    // Ali's past call for مسخ (selected)
    await this.pastSelectedApplication(metamorphosis, 'ali');

    // ---------- بوف کور: Ali's literary edition is in final review (2 parts)
    const blindReq = await this.request(
      'blindowl',
      BookRequestStatus.IN_PRODUCTION,
      1320,
      1000,
      150,
      { offset: 1700 },
    );
    const blindDir = await this.direction(
      blindReq,
      'blindowl',
      DirectionStatus.FINALIZED,
      900,
      { performance: { literary: 72, dramatic: 18, neutral: 10 } },
      { finalizedDaysAgo: 100 },
    );
    const blindLit = await this.edition(
      {
        book: 'blindowl',
        title: 'نسخهٔ ادبی',
        summary: 'روایت ادبی و درونی در دو بخش.',
        tags: ['اجرای ادبی', 'تک‌گوینده'],
        narrators: [{ key: 'ali', role: 'راوی' }],
        status: EditionStatus.UNDER_REVIEW,
        published: false,
        episodes: 2,
        publishedEpisodes: 0,
        listeners: 0,
        ageDays: 60,
      },
      blindReq,
      blindDir,
    );
    await this.ds.manager.update(BookRequest, blindReq, { editionId: blindLit.id });
    await this.deliverForReview(blindLit, 'ali', [1, 2], daysFromNow(20));

    // ---------- صد سال تنهایی: selection finalized (2 narrators), production starting
    await this.solitude();

    // ---------- open calls: بیگانه and برادران کارامازوف
    const strangerReq = await this.request(
      'stranger',
      BookRequestStatus.NARRATOR_SELECTION,
      1610,
      1000,
      90,
      { offset: 2600 },
    );
    const strangerDir = await this.direction(
      strangerReq,
      'stranger',
      DirectionStatus.FINALIZED,
      980,
      {
        narrator_count: { single: 81, multiple: 19 },
        atmosphere: { minimal: 62, dark: 28, natural: 10 },
      },
      {
        finalizedDaysAgo: 12,
        brief: {
          summary: 'تک‌گوینده، روایت سرد و مینیمال.',
          items: [
            {
              dimensionKey: 'narrator_count',
              label: 'گوینده',
              value: 'تک‌گوینده',
              optionKeys: ['single'],
            },
            { dimensionKey: 'atmosphere', label: 'فضا', value: 'مینیمال', optionKeys: ['minimal'] },
          ],
          selectedProposalId: null,
        },
      },
    );
    const strangerNew = await this.edition(
      {
        book: 'stranger',
        title: 'نسخهٔ سرد',
        summary: 'تفسیری تازه: روایت سرد و درونی با یک گوینده.',
        tags: ['نسخهٔ مینیمال', 'تک‌گوینده', 'روایت سرد'],
        narrators: [],
        status: EditionStatus.SELECTION,
        published: false,
        episodes: 0,
        publishedEpisodes: 0,
        listeners: 0,
        brief: {
          summary: 'تک‌گوینده، روایت سرد و مینیمال.',
          items: [
            {
              dimensionKey: 'narrator_count',
              label: 'گوینده',
              value: 'تک‌گوینده',
              optionKeys: ['single'],
            },
          ],
          selectedProposalId: null,
        },
        briefVoters: 980,
        ageDays: 15,
      },
      strangerReq,
      strangerDir,
    );
    await this.ds.manager.update(BookRequest, strangerReq, { editionId: strangerNew.id });
    await this.call(strangerNew, strangerDir, strangerReq, 'stranger', {
      slots: 2,
      closesInDays: 3,
      total: 54,
      competing: 19,
      named: [],
    });

    const karaReq = await this.request(
      'karamazov',
      BookRequestStatus.NARRATOR_SELECTION,
      2312,
      2500,
      140,
      { offset: 900 },
    );
    const karaDir = await this.direction(
      karaReq,
      'karamazov',
      DirectionStatus.FINALIZED,
      1500,
      {
        narrator_count: { single: 66, multiple: 34 },
        music: { none: 70, limited: 25, cinematic: 5 },
      },
      {
        finalizedDaysAgo: 6,
        brief: {
          summary: 'نسخهٔ ادبی، تک‌گوینده، بدون موسیقی.',
          items: [
            {
              dimensionKey: 'narrator_count',
              label: 'گوینده',
              value: 'تک‌گوینده',
              optionKeys: ['single'],
            },
            { dimensionKey: 'music', label: 'موسیقی', value: 'بدون موسیقی', optionKeys: ['none'] },
          ],
          selectedProposalId: null,
        },
      },
    );
    const kara = await this.edition(
      {
        book: 'karamazov',
        title: 'نسخهٔ ادبی',
        summary: 'نسخهٔ ادبی، تک‌گوینده، بدون موسیقی.',
        tags: ['اجرای ادبی', 'تک‌گوینده', 'بدون موسیقی'],
        narrators: [],
        status: EditionStatus.SELECTION,
        published: false,
        episodes: 0,
        publishedEpisodes: 0,
        listeners: 0,
        brief: {
          summary: 'نسخهٔ ادبی، تک‌گوینده، بدون موسیقی.',
          items: [
            {
              dimensionKey: 'narrator_count',
              label: 'گوینده',
              value: 'تک‌گوینده',
              optionKeys: ['single'],
            },
          ],
          selectedProposalId: null,
        },
        briefVoters: 1500,
        ageDays: 8,
      },
      karaReq,
      karaDir,
    );
    await this.ds.manager.update(BookRequest, karaReq, { editionId: kara.id });
    await this.call(kara, karaDir, karaReq, 'karamazov', {
      slots: 1,
      closesInDays: 12,
      total: 31,
      competing: 12,
      named: [],
    });

    // ---------- سمفونی مردگان: community direction active
    const symReq = await this.request(
      'symphony',
      BookRequestStatus.DIRECTION_ACTIVE,
      4108,
      4000,
      200,
      { offset: 50 },
    );
    const symDir = await this.direction(
      symReq,
      'symphony',
      DirectionStatus.ACTIVE,
      1926,
      {
        pacing: { slow: 74, normal: 21, fast: 5 },
        performance: { dramatic: 61, literary: 27, neutral: 12 },
        voice: { male: 68, female: 24, any: 8 },
        music: { limited: 82, none: 12, cinematic: 6 },
        atmosphere: { dark: 44, minimal: 31, cinematic: 18, natural: 7 },
        narrator_count: { multiple: 57, single: 43 },
      },
      { closesAt: daysFromNow(6), offset: 50 },
    );
    await this.ds.manager.update(CreativeDirection, symDir, {
      publicNote:
        'شرح نهایی ۲۰ آبان پس از بازبینی تیم نوا منتشر می‌شود و فراخوان گوینده با ۳ جایگاه باز می‌شود.',
    });
    await this.proposal(
      symDir,
      symReq,
      'symphony',
      this.u('hamed'),
      '«کتاب چهار راوی دارد؛ پیشنهاد می‌کنم چهار گوینده داشته باشد و آیدین با صدایی شکسته و آرام روایت شود. موسیقی فقط ضرب‌آهنگ‌های محلی اردبیل، بسیار کم.»',
      ['چهار گوینده', 'روایت آهسته', 'موسیقی محلی محدود'],
      538,
      40,
      { comments: 24, ageDays: 2, title: 'چهار راوی، چهار گوینده؛ آیدین با صدایی شکسته و آرام.' },
    );
    await this.proposal(
      symDir,
      symReq,
      'symphony',
      this.u('leila'),
      '«یک گویندهٔ مرد کافی است اما باید رنگ صدایش را برای هر راوی تغییر دهد. فضاسازی تاریک بدون جلوه‌های اغراق‌آمیز؛ صدای برف و باد کافی است.»',
      ['تک‌گوینده', 'فضای تاریک', 'صدای محیط'],
      341,
      28,
      { comments: 12, ageDays: 5 },
    );
    for (let i = 0; i < 21; i++) {
      await this.proposal(
        symDir,
        symReq,
        'symphony',
        this.pool[300 + i],
        pick(PROPOSAL_TEXTS),
        [pick(['روایت آهسته', 'چند گوینده', 'فضای تاریک', 'بدون موسیقی'])],
        rint(3, 200),
        rint(0, 30),
      );
    }
    for (const [i, s] of [
      ['اجرای نمایشی', 45],
      ['اجرای ادبی', 62],
      ['چند گوینده با فضای تاریک', 75],
    ].entries()) {
      const asset = await this.playable(
        AudioAssetKind.REFERENCE_SAMPLE,
        this.u('editor'),
        s[1] as number,
      );
      await this.ins(ReferenceSample, [
        {
          directionId: symDir,
          title: s[0] as string,
          assetId: asset,
          durationSec: s[1] as number,
          sortOrder: i,
        },
      ]);
    }

    // ---------- demand only
    const blindnessReq = await this.request(
      'blindness',
      BookRequestStatus.GATHERING_DEMAND,
      980,
      2000,
      80,
      { offset: 1100 },
    );
    await this.direction(
      blindnessReq,
      'blindness',
      DirectionStatus.COLLECTING,
      210,
      {
        voice: { female: 55, male: 30, any: 15 },
        atmosphere: { dark: 60, minimal: 25, natural: 15 },
      },
      { offset: 1100 },
    );
    const kelidarReq = await this.request(
      'kelidar',
      BookRequestStatus.GATHERING_DEMAND,
      2312,
      2500,
      260,
      { offset: 1500 },
    );
    await this.direction(
      kelidarReq,
      'kelidar',
      DirectionStatus.COLLECTING,
      540,
      {
        narrator_count: { multiple: 62, single: 38 },
        music: { limited: 70, none: 20, cinematic: 10 },
      },
      { offset: 1500 },
    );
    const savReq = await this.request(
      'savushun',
      BookRequestStatus.GATHERING_DEMAND,
      312,
      1000,
      45,
      { offset: 3800 },
    );
    await this.direction(
      savReq,
      'savushun',
      DirectionStatus.COLLECTING,
      120,
      { voice: { female: 72, any: 18, male: 10 } },
      { offset: 3800 },
    );
    const idiotReq = await this.request(
      'idiot',
      BookRequestStatus.GATHERING_DEMAND,
      412,
      2000,
      60,
      { offset: 2400 },
    );
    await this.direction(idiotReq, 'idiot', DirectionStatus.COLLECTING, 90, {}, { offset: 2400 });
    const potterReq = await this.request('potter', BookRequestStatus.UNAVAILABLE, 2904, 1000, 300, {
      offset: 700,
    });
    await this.direction(potterReq, 'potter', DirectionStatus.COLLECTING, 0, {}, {});
  }

  private async reviewText(
    editionId: string,
    bookId: string,
    userKey: string,
    score: number,
    review: string,
    ageDays: number,
  ) {
    const uid = this.u(userKey);
    await this.ds.manager.delete(Rating, { editionId, userId: uid });
    await this.ins(Rating, [
      {
        editionId,
        bookId,
        userId: uid,
        score,
        criteria: {
          audio_quality: score,
          faithfulness: score,
          characters: score,
          pronunciation: score,
          brief_fit: score,
        },
        review,
        createdAt: daysAgo(ageDays),
      },
    ]);
    // a few more anonymous-ish reviews for depth
    const texts = [
      'اجرای بسیار دقیقی بود.',
      'کیفیت ضبط عالی است.',
      'شخصیت‌ها به خوبی از هم جدا شده‌اند.',
      'سرعت روایت برایم کمی کند بود.',
    ];
    const plain = await this.ds.manager.find(Rating, {
      where: { editionId, review: IsNull() },
      order: { createdAt: 'DESC' },
      take: 3,
    });
    for (const row of plain) await this.ds.manager.update(Rating, row.id, { review: pick(texts) });
  }

  private async simpleEdition(
    bookKey: string,
    title: string,
    summary: string,
    tags: string[],
    narrators: { key: string; role: string }[],
    episodes: number,
    rating: { avg: number; count: number },
    listeners: number,
    ageDays: number,
  ) {
    const req = await this.request(
      bookKey,
      BookRequestStatus.FULFILLED,
      rint(600, 1400),
      600,
      ageDays + 120,
      { offset: rint(0, 4000) },
    );
    const dir = await this.direction(
      req,
      bookKey,
      DirectionStatus.FINALIZED,
      rint(300, 700),
      {},
      { finalizedDaysAgo: ageDays + 70 },
    );
    const e = await this.edition(
      {
        book: bookKey,
        title,
        summary,
        tags,
        narrators,
        status: EditionStatus.COMPLETED,
        published: true,
        episodes,
        publishedEpisodes: episodes,
        rating,
        listeners,
        ageDays,
      },
      req,
      dir,
    );
    await this.ds.manager.update(BookRequest, req, { editionId: e.id });
    return e;
  }

  /** A narrator call with applications, auditions, supports and technical checks. */
  private async call(
    edition: Edition,
    directionId: string,
    requestId: string,
    bookKey: string,
    opts: {
      slots: number;
      closesInDays: number;
      total: number;
      competing: number;
      named: {
        key: string;
        support: number;
        pitch: string;
        tags: string[];
        choices: Record<string, string>;
      }[];
      auditionText?: string;
      auditionTextRef?: string;
      status?: NarratorCallStatus;
    },
  ) {
    const cid = id();
    await this.ins(NarratorCall, [
      {
        id: cid,
        editionId: edition.id,
        status: opts.status ?? NarratorCallStatus.OPEN,
        slots: opts.slots,
        opensAt: daysAgo(14),
        closesAt: daysFromNow(opts.closesInDays),
        resultsExpectedAt: daysFromNow(opts.closesInDays + 12),
        maxSupportsPerUser: 3,
        auditionMinSec: 120,
        auditionMaxSec: 300,
        allowReapplyAfterWithdraw: true,
        auditionText: opts.auditionText ?? 'متن مشترک آزمون از فصل اول کتاب.',
        auditionTextRef: opts.auditionTextRef ?? 'فصل ۱',
        scoringConfig: DEFAULT_SCORING,
      },
    ]);
    const apps = new Map<string, string>();
    // distinct applicants: one application per narrator per call
    const genericStart = rint(0, this.poolNarrators.length - 1);
    const supporterStart = rint(0, 3000);
    let supporterCursor = 0;
    const supports: Partial<ApplicationSupport>[] = [];
    for (let i = 0; i < opts.total; i++) {
      const named = opts.named[i];
      const narratorId = named
        ? this.u(named.key)
        : this.poolNarrators[(genericStart + i) % this.poolNarrators.length];
      const competing = i < opts.competing;
      const status = competing
        ? ApplicationStatus.UNDER_REVIEW
        : i < opts.competing + Math.floor((opts.total - opts.competing) * 0.25)
          ? ApplicationStatus.SUBMITTED
          : ApplicationStatus.REJECTED;
      const duration = rint(125, 290);
      const audition = await this.playable(AudioAssetKind.AUDITION, narratorId, duration);
      const choices = named?.choices ?? {
        voice: pick(['male', 'female']),
        performance: pick(['dramatic', 'literary']),
        pacing: pick(['slow', 'normal']),
        narrator_count: 'single',
        music: pick(['none', 'limited']),
      };
      const proposal = await this.proposal(
        directionId,
        requestId,
        bookKey,
        narratorId,
        named?.pitch ?? `«${pick(AUDITION_PITCHES)}»`,
        named?.tags ?? [pick(['صدای بم', 'صدای گرم', 'صدای روشن']), pick(['رمان', 'کلاسیک جهان'])],
        0,
        0,
        {
          kind: ProposalKind.NARRATOR,
          choices,
          title: 'تفسیر من از این کتاب',
          approach: {
            narration:
              'راسکولنیکف برای من شخصیتی است که بیشتر از آنکه حرف بزند، فکر می‌کند. پس روایت را نزدیک به میکروفون و با صدایی خسته اجرا می‌کنم تا شنونده احساس کند داخل ذهن اوست.',
            narratorCount: 'تک‌گوینده',
            pacing: 'آهسته؛ حدود ۱۳۰ کلمه در دقیقه',
            performance: 'نمایشی کنترل‌شده',
            voice: 'بم، خسته و درونی',
            music: 'بدون موسیقی متن',
            soundDesign: 'صدای محیط محدود',
            atmosphere: 'تاریک و نزدیک',
            characters: 'تغییر لحن، بدون تقلید صدا',
          },
        },
      );
      const support = competing ? (named?.support ?? rint(4, 58)) : 0;
      const aid = id();
      apps.set(named?.key ?? `g${i}`, aid);
      await this.ins(NarratorApplication, [
        {
          id: aid,
          callId: cid,
          editionId: edition.id,
          narratorId,
          proposalId: proposal,
          auditionAssetId: audition,
          auditionDurationSec: duration,
          auditionMarkers: [
            { label: 'راوی', atSec: 0 },
            { label: 'راسکولنیکف', atSec: 58 },
            { label: 'آلیونا ایوانونا', atSec: 94 },
          ],
          pitch: (named?.pitch ?? pick(AUDITION_PITCHES)).replace(/[«»]/g, ''),
          status,
          technicalCheck: competing
            ? TechnicalCheck.PASSED
            : status === ApplicationStatus.SUBMITTED
              ? TechnicalCheck.PENDING
              : TechnicalCheck.FAILED,
          technicalNote: status === ApplicationStatus.REJECTED ? 'نویز زمینه بیش از حد مجاز' : null,
          supportCount: support,
          availabilityScore: 1,
          statusChangedAt: daysAgo(rint(1, 10)),
          // the named narrators are the newest auditions
          createdAt: named ? daysAgo(0.2 + i * 0.3) : daysAgo(rint(2, 13)),
        },
      ]);
      for (let s = 0; s < support; s++) {
        supports.push({
          applicationId: aid,
          callId: cid,
          userId: this.pool[(supporterStart + supporterCursor++) % this.pool.length],
        });
      }
    }
    await this.ins(ApplicationSupport, supports);
    return { callId: cid, apps };
  }

  /** Ali's earlier, successful audition for مسخ (keeps "selection" stats honest). */
  private async pastSelectedApplication(edition: Edition, narratorKey: string) {
    const cid = id();
    await this.ins(NarratorCall, [
      {
        id: cid,
        editionId: edition.id,
        status: NarratorCallStatus.FINALIZED,
        slots: 1,
        opensAt: daysAgo(420),
        closesAt: daysAgo(400),
        finalizedAt: daysAgo(395),
        scoringConfig: DEFAULT_SCORING,
      },
    ]);
    const audition = await this.playable(AudioAssetKind.AUDITION, this.u(narratorKey), 180);
    const proposal = await this.proposal(
      edition.directionId!,
      edition.requestId!,
      'metamorphosis',
      this.u(narratorKey),
      '«اجرای نمایشی خانوادهٔ زامزا با تفکیک لحن هر شخصیت.»',
      ['اجرای نمایشی'],
      0,
      0,
      { kind: ProposalKind.NARRATOR },
    );
    const aid = id();
    await this.ins(NarratorApplication, [
      {
        id: aid,
        callId: cid,
        editionId: edition.id,
        narratorId: this.u(narratorKey),
        proposalId: proposal,
        auditionAssetId: audition,
        auditionDurationSec: 180,
        pitch: 'اجرای نمایشی خانوادهٔ زامزا',
        status: ApplicationStatus.SELECTED,
        technicalCheck: TechnicalCheck.PASSED,
        supportCount: 214,
        createdAt: daysAgo(410),
      },
    ]);
    await this.ds.manager.update(
      EditionNarrator,
      { editionId: edition.id, userId: this.u(narratorKey) },
      { applicationId: aid },
    );
  }

  /** 1984 cinematic: ep8 needs a revision, ep9 is queued for processing, ep10+ are planned. */
  private async inFlight1984(edition: Edition) {
    const ali = this.u('ali');
    const ep8 = await this.ds.manager.findOneByOrFail(Episode, {
      editionId: edition.id,
      number: 8,
    });
    const original8 = await this.asset(AudioAssetKind.ORIGINAL_UPLOAD, ali, 48 * 60);
    const hq8 = await this.asset(AudioAssetKind.STREAM_HQ, ali, 48 * 60, original8);
    const rev8 = id();
    await this.ins(EpisodeRevision, [
      {
        id: rev8,
        episodeId: ep8.id,
        revisionNumber: 1,
        status: RevisionStatus.CHANGES_REQUESTED,
        uploadedById: ali,
        originalAssetId: original8,
        streamHqAssetId: hq8,
        narratorIds: [ali, this.u('sara')],
        processingReport: {
          loudnessBefore: -16.2,
          loudnessAfter: -19,
          durationSec: 2880,
          sampleRate: 48_000,
          bitDepth: 24,
          format: 'wav',
          findings: [
            { severity: 'warning', code: 'background_noise', atSeconds: 760, endSeconds: 785 },
          ],
        },
        submittedAt: daysAgo(3),
        reviewedById: this.u('reviewer'),
        reviewedAt: daysAgo(1),
        reviewDecision: ReviewDecision.REQUEST_REVISION,
        reviewFeedback:
          'نویز زمینه در دقیقهٔ ۱۲:۴۰ تا ۱۳:۰۵؛ لطفاً این بخش را دوباره ضبط یا پاک‌سازی کنید.',
      },
    ]);
    await this.ds.manager.update(Episode, ep8.id, {
      status: EpisodeStatus.REVISION_REQUIRED,
      activeRevisionId: rev8,
      durationSec: 2880,
    });

    // ep9: uploaded and queued — the simulated processor will pick it up on boot
    const ep9 = await this.ds.manager.findOneByOrFail(Episode, {
      editionId: edition.id,
      number: 9,
    });
    const original9 = await this.asset(AudioAssetKind.ORIGINAL_UPLOAD, ali, 44 * 60);
    await this.ds.manager.update(AudioAsset, original9, {
      status: AudioAssetStatus.STORED,
      originalFilename: '1984-ch09-master.wav',
    });
    const rev9 = id();
    await this.ins(EpisodeRevision, [
      {
        id: rev9,
        episodeId: ep9.id,
        revisionNumber: 1,
        status: RevisionStatus.PROCESSING,
        uploadedById: ali,
        originalAssetId: original9,
        narratorIds: [ali],
      },
    ]);
    await this.ds.manager.update(Episode, ep9.id, {
      status: EpisodeStatus.UPLOADED,
      activeRevisionId: rev9,
    });
    await this.ins(ProcessingJob, [
      {
        assetId: original9,
        kind: ProcessingJobKind.EPISODE_MASTER,
        subjectId: rev9,
        status: ProcessingJobStatus.QUEUED,
      },
    ]);

    await this.ds.manager.update(
      Episode,
      { editionId: edition.id, number: 10 },
      {
        dueDate: daysFromNow(10),
        scheduledPublishAt: daysFromNow(17),
        sourceLabel: 'بخش دوم، فصل نهم کتاب',
      },
    );
    await this.ds.manager.update(
      Episode,
      { editionId: edition.id, number: 11 },
      { dueDate: daysFromNow(17), scheduledPublishAt: daysFromNow(24) },
    );
  }

  /** Episodes uploaded, processed and submitted — waiting for the quality reviewer. */
  private async deliverForReview(
    edition: Edition,
    narratorKey: string,
    numbers: number[],
    publishAt: Date,
  ) {
    const nid = this.u(narratorKey);
    for (const n of numbers) {
      const ep = await this.ds.manager.findOneByOrFail(Episode, {
        editionId: edition.id,
        number: n,
      });
      const original = await this.asset(AudioAssetKind.ORIGINAL_UPLOAD, nid, ep.durationSec);
      const master = await this.asset(
        AudioAssetKind.PROCESSED_MASTER,
        nid,
        ep.durationSec,
        original,
      );
      const hq = await this.asset(AudioAssetKind.STREAM_HQ, nid, ep.durationSec, original);
      const lq = await this.asset(AudioAssetKind.STREAM_LQ, nid, ep.durationSec, original);
      const rid = id();
      await this.ins(EpisodeRevision, [
        {
          id: rid,
          episodeId: ep.id,
          revisionNumber: 1,
          status: RevisionStatus.IN_REVIEW,
          uploadedById: nid,
          originalAssetId: original,
          masterAssetId: master,
          streamHqAssetId: hq,
          streamLqAssetId: lq,
          narratorIds: [nid],
          processingReport: {
            loudnessBefore: -17,
            loudnessAfter: -19,
            durationSec: ep.durationSec,
            sampleRate: 48_000,
            bitDepth: 24,
            format: 'wav',
            findings: [],
          },
          submittedAt: daysAgo(2),
        },
      ]);
      await this.ds.manager.update(Episode, ep.id, {
        status: EpisodeStatus.READY_FOR_REVIEW,
        activeRevisionId: rid,
        scheduledPublishAt: publishAt,
        title: n === 1 ? 'بخش یکم' : 'بخش دوم',
      });
    }
  }

  private async solitude() {
    const req = await this.request('solitude', BookRequestStatus.IN_PRODUCTION, 3200, 2500, 210, {
      offset: 600,
    });
    const dir = await this.direction(
      req,
      'solitude',
      DirectionStatus.FINALIZED,
      2400,
      {
        narrator_count: { multiple: 71, single: 29 },
        pacing: { slow: 64, normal: 30, fast: 6 },
        music: { limited: 77, none: 18, cinematic: 5 },
      },
      {
        finalizedDaysAgo: 60,
        brief: {
          summary: 'نسخهٔ ادبی، چندصدایی، موسیقی محدود؛ روایت گرم و آهسته.',
          items: [
            {
              dimensionKey: 'narrator_count',
              label: 'گوینده',
              value: 'چند گوینده',
              optionKeys: ['multiple'],
            },
            { dimensionKey: 'pacing', label: 'سرعت', value: 'روایت آهسته', optionKeys: ['slow'] },
            {
              dimensionKey: 'music',
              label: 'موسیقی',
              value: 'موسیقی محدود',
              optionKeys: ['limited'],
            },
          ],
          selectedProposalId: null,
        },
      },
    );
    const ed = await this.edition(
      {
        book: 'solitude',
        title: 'نسخهٔ ادبی',
        summary: 'نسخهٔ ادبی، چندصدایی، موسیقی محدود.',
        tags: ['نسخهٔ ادبی', 'چندصدایی', 'موسیقی محدود'],
        narrators: [
          { key: 'neda', role: 'راوی اصلی' },
          { key: 'sara', role: 'صدای اورسولا و زنان خانواده' },
        ],
        status: EditionStatus.IN_PRODUCTION,
        published: false,
        episodes: 20,
        publishedEpisodes: 0,
        listeners: 0,
        briefVoters: 2400,
        ageDays: 1,
      },
      req,
      dir,
    );
    await this.ds.manager.update(BookRequest, req, { editionId: ed.id });
    const { callId, apps } = await this.call(ed, dir, req, 'solitude', {
      slots: 2,
      closesInDays: -12,
      total: 84,
      competing: 31,
      status: NarratorCallStatus.FINALIZED,
      named: [
        {
          key: 'neda',
          support: 281,
          pitch:
            '«ماکوندو را مثل قصه‌ای که مادربزرگ شب‌ها تعریف می‌کند روایت می‌کنم؛ گرم، آهسته و بی‌عجله.»',
          tags: ['صدای گرم', 'رمان'],
          choices: { narrator_count: 'multiple', pacing: 'slow', music: 'limited' },
        },
        {
          key: 'sara',
          support: 205,
          pitch: '«صدای اورسولا و زنان خانواده با رنگ‌های متمایز.»',
          tags: ['شخصیت‌پردازی'],
          choices: { narrator_count: 'multiple', pacing: 'slow', music: 'limited' },
        },
        {
          key: 'ali',
          support: 190,
          pitch: '«روایت ادبی و آرام با یک صدا برای همهٔ نسل‌ها.»',
          tags: ['صدای بم', 'اجرای ادبی'],
          choices: { narrator_count: 'single', pacing: 'slow', music: 'none' },
        },
        {
          key: 'kaveh',
          support: 340,
          pitch: '«اجرای پرانرژی و چندلایه برای هر نسل.»',
          tags: ['صدای روشن'],
          choices: { narrator_count: 'multiple', pacing: 'normal', music: 'limited' },
        },
      ],
    });
    await this.ds.manager.update(NarratorCall, callId, {
      finalizedAt: daysAgo(1),
      closesAt: daysAgo(12),
    });
    const neda = apps.get('neda')!;
    const sara = apps.get('sara')!;
    const ali = apps.get('ali')!;
    const kaveh = apps.get('kaveh')!;
    await this.ds.manager.update(NarratorApplication, neda, {
      status: ApplicationStatus.SELECTED,
      editorialFeedback: 'نزدیک‌ترین اجرا به شرح جامعه: روایت گرم و آهسته؛ کیفیت ضبط استودیویی.',
    });
    await this.ds.manager.update(NarratorApplication, sara, {
      status: ApplicationStatus.SELECTED,
      editorialFeedback:
        'تنوع رنگ صدا برای شخصیت‌های زن، همان‌طور که در «چند گوینده» خواسته شده بود.',
    });
    await this.ds.manager.update(NarratorApplication, ali, {
      status: ApplicationStatus.REJECTED,
      editorialFeedback: 'اجرای قوی، اما با شرح “چند گوینده” هم‌خوانی کمتری داشت.',
    });
    await this.ds.manager.update(NarratorApplication, kaveh, {
      status: ApplicationStatus.REJECTED,
      editorialFeedback:
        'در ارزیابی فنی به دلیل نویز ضبط امتیاز کافی نگرفت؛ می‌توانید در فراخوان‌های بعدی شرکت کنید.',
    });
    await this.ds.manager.update(
      NarratorApplication,
      { callId, status: ApplicationStatus.UNDER_REVIEW },
      { status: ApplicationStatus.REJECTED },
    );
    await this.ds.manager.update(
      EditionNarrator,
      { editionId: ed.id, userId: this.u('neda') },
      { applicationId: neda },
    );
    await this.ds.manager.update(
      EditionNarrator,
      { editionId: ed.id, userId: this.u('sara') },
      { applicationId: sara },
    );
    await this.ins(EditorialEvaluation, [
      {
        applicationId: neda,
        reviewerId: this.u('editor'),
        scores: { audio_quality: 9.5, brief_fit: 9.6, performance: 9.1 },
        overall: 9.4,
      },
      {
        applicationId: sara,
        reviewerId: this.u('editor'),
        scores: { audio_quality: 9, brief_fit: 9.2, performance: 9.1 },
        overall: 9.1,
      },
      {
        applicationId: ali,
        reviewerId: this.u('editor'),
        scores: { audio_quality: 9.3, brief_fit: 6.5, performance: 9 },
        overall: 8.2,
      },
      {
        applicationId: kaveh,
        reviewerId: this.u('editor'),
        scores: { audio_quality: 5.2, brief_fit: 8, performance: 8.5 },
        overall: 6.4,
      },
    ]);
    const rank = (aid: string, support: number, editorial: number) => ({
      applicationId: aid,
      narratorId: '',
      status: ApplicationStatus.SHORTLISTED,
      technicalCheck: TechnicalCheck.PASSED,
      communitySupport: support,
      editorialScore: editorial,
      reputation: 70,
      briefFit: 1,
      availability: 1,
      communityRank: 0,
      components: {
        community: support / 340,
        editorial: editorial / 10,
        reputation: 0.7,
        briefFit: 1,
        availability: 1,
      },
      score: 0,
      eligible: editorial >= 7,
      ineligibleReasons: editorial >= 7 ? [] : ['below_editorial_gate'],
    });
    await this.ins(SelectionDecision, [
      {
        callId,
        status: SelectionDecisionStatus.FINALIZED,
        ranking: [
          rank(kaveh, 340, 6.4),
          rank(neda, 281, 9.4),
          rank(ali, 190, 8.2),
          rank(sara, 205, 9.1),
        ],
        scoringConfig: DEFAULT_SCORING,
        picks: [
          {
            applicationId: neda,
            role: 'راوی اصلی',
            rationale: 'نزدیک‌ترین اجرا به شرح جامعه: روایت گرم و آهسته؛ کیفیت ضبط استودیویی.',
          },
          {
            applicationId: sara,
            role: 'صدای اورسولا و زنان خانواده',
            rationale:
              'تنوع رنگ صدا برای شخصیت‌های زن، همان‌طور که در «چند گوینده» خواسته شده بود.',
          },
        ],
        publicSummary:
          'از میان ۸۴ پیشنهاد و ۳۱ آزمون صدا، دو گوینده با ترکیب حمایت ۳٬۲۰۰ شنونده و ارزیابی تیم نوا انتخاب شدند. تولید از امروز آغاز می‌شود.',
        publicNote:
          'پرحمایت‌ترین آزمون (۳۴۰ حمایت) در ارزیابی فنی به دلیل نویز ضبط امتیاز کافی نگرفت؛ گوینده می‌تواند در فراخوان‌های بعدی شرکت کند.',
        decidedById: this.u('editor'),
        finalizedAt: daysAgo(1),
      },
    ]);
  }

  // ------------------------------------------------------------------ money

  /** Six months of paid purchases → entitlements + ledger (via the domain distribution). */
  private async seedPurchasesAndRevenue() {
    const aliEditions = [
      this.editions.get('crime:نسخهٔ سینمایی')!,
      this.editions.get('1984:نسخهٔ سینمایی')!,
      this.editions.get('metamorphosis:نسخهٔ نمایشی')!,
      this.editions.get('stranger:نسخهٔ مینیمال')!,
    ];
    const others = [...this.editions.values()].filter(
      (e) => e.publicationStatus === PublicationStatus.PUBLISHED && !aliEditions.includes(e),
    );
    const targetsToman = [3.1, 4.2, 7.8, 9.1, 10.5, 12.4].map((m) => m * 1_000_000 * 10); // IRR
    const agreements = await this.ds.manager.find(RevenueAgreement);
    const ali = this.u('ali');
    const now = new Date();
    const owned = new Set<string>();
    let buyerCursor = 0;

    const purchases: Partial<Purchase>[] = [];
    const entitlements: Partial<Entitlement>[] = [];
    const ledger: Partial<LedgerEntry>[] = [];
    const events: Partial<PaymentEvent>[] = [];

    const sell = (edition: Edition, when: Date) => {
      let buyer = this.pool[buyerCursor++ % this.pool.length];
      let guard = 0;
      while (owned.has(`${buyer}:${edition.id}`) && guard++ < 50)
        buyer = this.pool[buyerCursor++ % this.pool.length];
      owned.add(`${buyer}:${edition.id}`);
      const agreement = agreements.find((a) => a.editionId === edition.id)!;
      const fee = Math.floor((PRICE * 100) / 10_000);
      const d = distributeSale(PRICE, fee, agreement.terms);
      const pid = id();
      purchases.push({
        id: pid,
        userId: buyer,
        editionId: edition.id,
        amount: PRICE,
        currency: 'IRR',
        status: PaymentStatus.PAID,
        revenueAgreementId: agreement.id,
        revenueTermsSnapshot: agreement.terms,
        gateway: 'mock',
        gatewayAuthority: `MOCK-SEED-${pid}`,
        gatewayRefId: String(10_000_000 + purchases.length),
        cardMask: '6037****1234',
        fee,
        paidAt: when,
        closedAt: when,
        expiresAt: when,
        createdAt: when,
        updatedAt: when,
      });
      entitlements.push({
        userId: buyer,
        editionId: edition.id,
        source: EntitlementSource.PURCHASE,
        sourceRef: pid,
        status: EntitlementStatus.ACTIVE,
        createdAt: when,
      });
      events.push({
        purchaseId: pid,
        type: PaymentEventType.VERIFIED,
        payload: { seed: true },
        createdAt: when,
      });
      const groupId = id();
      for (const l of d.lines) {
        ledger.push({
          groupId,
          entryType: l.entryType,
          accountType: l.accountType,
          accountId: l.accountId,
          amount: l.amount,
          currency: 'IRR',
          editionId: edition.id,
          purchaseId: pid,
          agreementId: agreement.id,
          description: 'sale',
          createdAt: when,
        });
      }
      return d.narrators.find((n) => n.narratorId === ali)?.amount ?? 0;
    };

    for (let m = 0; m < 6; m++) {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + m, 1));
      const end =
        m === 5 ? now : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 4 + m, 1));
      const span = end.getTime() - start.getTime();
      let earned = 0;
      let i = 0;
      while (earned < targetsToman[m]) {
        const ed = aliEditions[i % aliEditions.length];
        if (ed.publishedAt && ed.publishedAt > end) {
          i++;
          if (i > 5000) break;
          continue;
        }
        earned += sell(ed, new Date(start.getTime() + rnd() * span));
        i++;
        if (i % 3 === 0) sell(pick(others), new Date(start.getTime() + rnd() * span));
      }
    }
    await this.ins(Purchase, purchases, 40);
    await this.ins(Entitlement, entitlements);
    await this.ins(PaymentEvent, events);
    await this.ins(LedgerEntry, ledger, 80);
  }

  // ------------------------------------------------------------------ listening

  private async seedListening() {
    const days: Partial<ListeningDay>[] = [];
    const progress: Partial<ListeningProgress>[] = [];
    const published = [...this.editions.values()].filter(
      (e) => e.publicationStatus === PublicationStatus.PUBLISHED,
    );
    const weights = new Map(
      published.map((e) => [e.id, Math.max(20, Math.round(e.listenerCount / 40))]),
    );
    for (const e of published) {
      const eps = await this.ds.manager.find(Episode, {
        where: { editionId: e.id, status: EpisodeStatus.PUBLISHED },
        order: { number: 'ASC' },
        take: 3,
      });
      if (!eps.length) continue;
      const listeners = weights.get(e.id)!;
      const start = rint(0, 3500);
      for (let i = 0; i < listeners; i++) {
        const uid = this.pool[(start + i) % this.pool.length];
        const ep = eps[i % eps.length];
        const day = daysAgo(rint(0, 25)).toISOString().slice(0, 10);
        days.push({
          userId: uid,
          editionId: e.id,
          episodeId: ep.id,
          day,
          seconds: rint(600, ep.durationSec),
        });
        progress.push({
          userId: uid,
          editionId: e.id,
          episodeId: ep.id,
          positionSec: rint(60, ep.durationSec),
          completed: rnd() < 0.4,
        });
      }
    }
    // de-duplicate on the unique keys
    const seenDay = new Set<string>();
    const seenProg = new Set<string>();
    await this.ins(
      ListeningDay,
      days.filter((d) =>
        seenDay.has(`${d.userId}${d.episodeId}${d.day}`)
          ? false
          : (seenDay.add(`${d.userId}${d.episodeId}${d.day}`), true),
      ),
      80,
    );
    await this.ins(
      ListeningProgress,
      progress.filter((p) =>
        seenProg.has(`${p.userId}${p.episodeId}`)
          ? false
          : (seenProg.add(`${p.userId}${p.episodeId}`), true),
      ),
      80,
    );
  }

  // ------------------------------------------------------------------ the demo account

  /** مریم صالحی — the listener whose account, library and inbox appear in the design. */
  private async seedMaryam() {
    const me = this.u('maryam');
    const ed1984 = this.editions.get('1984:نسخهٔ سینمایی')!;
    const crime = this.editions.get('crime:نسخهٔ سینمایی')!;
    const blind = this.editions.get('blindowl:نسخهٔ کلاسیک')!;
    const prince = this.editions.get('prince:نسخهٔ کودک و نوجوان')!;

    // purchase of the cinematic Crime & Punishment, 5 days ago
    const agreement = await this.ds.manager.findOneByOrFail(RevenueAgreement, {
      editionId: crime.id,
    });
    const pid = id();
    const when = daysAgo(5);
    const fee = Math.floor((PRICE * 100) / 10_000);
    await this.ins(Purchase, [
      {
        id: pid,
        userId: me,
        editionId: crime.id,
        amount: PRICE,
        currency: 'IRR',
        status: PaymentStatus.PAID,
        revenueAgreementId: agreement.id,
        revenueTermsSnapshot: agreement.terms,
        gateway: 'mock',
        gatewayAuthority: `MOCK-SEED-${pid}`,
        gatewayRefId: '20231187',
        cardMask: '6037****9876',
        fee,
        paidAt: when,
        closedAt: when,
        expiresAt: when,
        createdAt: when,
        updatedAt: when,
      },
    ]);
    await this.ins(Entitlement, [
      {
        userId: me,
        editionId: crime.id,
        source: EntitlementSource.PURCHASE,
        sourceRef: pid,
        status: EntitlementStatus.ACTIVE,
        createdAt: when,
      },
    ]);
    const d = distributeSale(PRICE, fee, agreement.terms);
    const groupId = id();
    await this.ins(
      LedgerEntry,
      d.lines.map((l) => ({
        groupId,
        entryType: l.entryType,
        accountType: l.accountType,
        accountId: l.accountId,
        amount: l.amount,
        editionId: crime.id,
        purchaseId: pid,
        agreementId: agreement.id,
        description: 'sale',
        createdAt: when,
      })),
    );
    // the 1984 cinematic edition (in production) is owned too
    await this.ins(Entitlement, [
      {
        userId: me,
        editionId: ed1984.id,
        source: EntitlementSource.GRANT,
        sourceRef: 'هدیهٔ پیش‌خرید',
        status: EntitlementStatus.ACTIVE,
        createdAt: daysAgo(40),
      },
    ]);

    // listening state
    const ep = async (editionId: string, n: number) =>
      this.ds.manager.findOneByOrFail(Episode, { editionId, number: n });
    const e4 = await ep(ed1984.id, 4);
    const listened: [Edition, Episode, number][] = [
      [ed1984, await ep(ed1984.id, 1), (await ep(ed1984.id, 1)).durationSec],
      [ed1984, await ep(ed1984.id, 2), (await ep(ed1984.id, 2)).durationSec],
      [ed1984, await ep(ed1984.id, 3), (await ep(ed1984.id, 3)).durationSec],
      [ed1984, e4, 18 * 60 + 4],
      [blind, await ep(blind.id, 2), 1200],
      [prince, await ep(prince.id, 19), 600],
    ];
    await this.ds.manager.delete(ListeningProgress, { userId: me });
    for (const [i, [e, x, pos]] of listened.entries()) {
      const at = new Date(Date.now() - (listened.length - i) * 3_600_000);
      await this.ins(ListeningProgress, [
        {
          userId: me,
          editionId: e.id,
          episodeId: x.id,
          positionSec: pos,
          completed: pos >= x.durationSec - 15,
          createdAt: at,
          updatedAt: at,
        },
      ]);
      await this.ins(ListeningDay, [
        {
          userId: me,
          editionId: e.id,
          episodeId: x.id,
          day:
            at.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10)
              ? at.toISOString().slice(0, 10)
              : daysAgo(i).toISOString().slice(0, 10),
          seconds: pos,
        },
      ]);
    }
    await this.ins(Bookmark, [
      {
        userId: me,
        editionId: ed1984.id,
        episodeId: e4.id,
        positionSec: 12 * 60 + 4,
        note: '«جنگ صلح است»',
      },
      { userId: me, editionId: ed1984.id, episodeId: e4.id, positionSec: 5 * 60 + 30, note: null },
      {
        userId: me,
        editionId: ed1984.id,
        episodeId: (await ep(ed1984.id, 2)).id,
        positionSec: 9 * 60,
        note: null,
      },
    ]);
    const saved = [...this.editions.values()]
      .filter((e) => e.publicationStatus === PublicationStatus.PUBLISHED)
      .slice(0, 8);
    await this.ins(
      LibraryItem,
      saved.map((e) => ({ userId: me, editionId: e.id })),
    );
    await this.ins(Follow, [{ userId: me, targetType: FollowTarget.EDITION, targetId: ed1984.id }]);

    // demand, direction and casting participation
    const req = async (bookKey: string) =>
      this.ds.manager.findOneOrFail(BookRequest, {
        where: { bookId: this.books.get(bookKey)!.id },
        order: { createdAt: 'DESC' },
      });
    for (const key of ['kelidar', 'symphony', 'crime', 'solitude']) {
      const r = await req(key);
      if (
        !(await this.ds.manager.exists(RequestSupport, { where: { requestId: r.id, userId: me } }))
      ) {
        await this.ins(RequestSupport, [
          { requestId: r.id, userId: me, status: SupportStatus.ACTIVE },
        ]);
        await this.ds.manager.update(BookRequest, r.id, { supporterCount: r.supporterCount + 1 });
      }
      if (
        !(await this.ds.manager.exists(Follow, {
          where: { userId: me, targetType: FollowTarget.BOOK_REQUEST, targetId: r.id },
        }))
      ) {
        await this.ins(Follow, [
          { userId: me, targetType: FollowTarget.BOOK_REQUEST, targetId: r.id },
        ]);
      }
    }
    const blindness = await req('blindness');
    if (
      !(await this.ds.manager.exists(Follow, {
        where: { userId: me, targetType: FollowTarget.BOOK_REQUEST, targetId: blindness.id },
      }))
    ) {
      await this.ins(Follow, [
        { userId: me, targetType: FollowTarget.BOOK_REQUEST, targetId: blindness.id },
      ]);
    }
    const sym = await this.ds.manager.findOneByOrFail(CreativeDirection, {
      requestId: (await req('symphony')).id,
    });
    await this.ds.manager.delete(DirectionVote, { directionId: sym.id, userId: me });
    await this.ins(DirectionVote, [
      { directionId: sym.id, userId: me, dimensionKey: 'pacing', optionKey: 'slow' },
      { directionId: sym.id, userId: me, dimensionKey: 'performance', optionKey: 'dramatic' },
      { directionId: sym.id, userId: me, dimensionKey: 'music', optionKey: 'limited' },
      { directionId: sym.id, userId: me, dimensionKey: 'atmosphere', optionKey: 'dark' },
    ]);
    const crimeCall = await this.ds.manager.findOneByOrFail(NarratorCall, {
      editionId: this.editions.get('crime:نسخهٔ نمایشی')!.id,
    });
    for (const key of ['ali', 'hamed']) {
      const app = await this.ds.manager.findOneByOrFail(NarratorApplication, {
        callId: crimeCall.id,
        narratorId: this.u(key),
      });
      if (
        !(await this.ds.manager.exists(ApplicationSupport, {
          where: { applicationId: app.id, userId: me },
        }))
      ) {
        await this.ins(ApplicationSupport, [
          { applicationId: app.id, callId: crimeCall.id, userId: me },
        ]);
        await this.ds.manager.update(NarratorApplication, app.id, {
          supportCount: app.supportCount + 1,
        });
      }
    }
    // a few community proposals of hers (account stats)
    for (const key of ['symphony', 'kelidar', 'blindness']) {
      const r = await req(key);
      const dir = await this.ds.manager.findOneByOrFail(CreativeDirection, { requestId: r.id });
      await this.proposal(
        dir.id,
        r.id,
        key,
        me,
        pick(PROPOSAL_TEXTS),
        ['روایت آهسته'],
        rint(10, 80),
        rint(0, 8),
        { included: key === 'symphony' },
      );
    }

    // inbox
    const kelidar = this.books.get('kelidar')!;
    const notes: [NotificationCategory, string, string, number, boolean][] = [
      [
        NotificationCategory.REQUESTS,
        `درخواست «${kelidar.title}» به ۲٬۳۰۰ نفر رسید`,
        'فقط ۱۸۸ نفر دیگر تا بررسی برای تولید. دوستانتان را دعوت کنید.',
        0.008,
        false,
      ],
      [
        NotificationCategory.CASTING,
        'آزمون صدای تازه برای «جنایت و مکافات»',
        'حامد بهداد‌نیا پیشنهاد «اجرای اعتراف‌گونه» را ارسال کرد. گوش دهید و اگر پسندیدید حمایت کنید.',
        0.04,
        false,
      ],
      [
        NotificationCategory.DIRECTION,
        'شرح خلاقانهٔ «سمفونی مردگان» نهایی شد',
        'جامعه اجرای نمایشی، روایت آهسته و چند گوینده را ترجیح داد. فراخوان گوینده از فردا باز است.',
        0.12,
        false,
      ],
      [
        NotificationCategory.COMMENTS,
        'لیلا حسینی به نظر شما پاسخ داد',
        '«موافقم، صدای برف و باد کافی است و موسیقی لازم نیست.»',
        0.2,
        false,
      ],
      [
        NotificationCategory.CASTING,
        'گویندگان «صد سال تنهایی» انتخاب شدند',
        'ندا شریفی و سارا مرادی، با ترکیب حمایت جامعه و ارزیابی تیم نوا.',
        1,
        true,
      ],
      [
        NotificationCategory.EPISODES,
        'فصل هفتم «۱۹۸۴» منتشر شد',
        'نسخهٔ سینمایی، با صدای علی احمدی و سارا مرادی.',
        2,
        true,
      ],
      [
        NotificationCategory.EPISODES,
        'تولید «مسخ» کامل شد',
        'هر ۸ فصل نسخهٔ نمایشی در دسترس است. اولین نفری باشید که امتیاز می‌دهد.',
        4,
        true,
      ],
      [
        NotificationCategory.PURCHASES,
        'خرید شما انجام شد',
        'نسخهٔ سینمایی «جنایت و مکافات»، ۱۸۹٬۰۰۰ تومان. فاکتور به ایمیل شما ارسال شد.',
        5,
        true,
      ],
    ];
    await this.ins(
      Notification,
      notes.map(([category, title, body, ago, read]) => ({
        userId: me,
        category,
        title,
        body,
        link: null,
        readAt: read ? daysAgo(ago) : null,
        createdAt: daysAgo(ago),
      })),
    );
  }

  // ------------------------------------------------------------------ derived caches

  /** Rating caches and reputation snapshots are recomputed with the domain functions. */
  private async refreshCaches() {
    const editions = await this.ds.manager.find(Edition);
    for (const e of editions) {
      const scores = (
        await this.ds.manager.find(Rating, { where: { editionId: e.id }, select: { score: true } })
      ).map((r) => r.score);
      if (!scores.length) continue;
      const agg = aggregateRatings(scores);
      await this.ds.manager.update(Edition, e.id, {
        ratingAverage: agg.average,
        ratingCount: agg.count,
        ratingDistribution: agg.distribution as unknown as Record<string, number>,
      });
    }
    for (const n of NARRATORS) await this.stats.recompute(this.u(n.key));
  }
}
