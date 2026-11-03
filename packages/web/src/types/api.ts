/**
 * Read models returned by the API. The business rules live in the API and the
 * shared domain package; the web only renders these projections.
 */
import type {
  ApplicationStatus,
  BookJourneyStage,
  BookRequestStatus,
  DirectionStatus,
  EditionStatus,
  EpisodeStatus,
  NarratorCallStatus,
  NotificationCategory,
  PaymentStatus,
  PublicationStatus,
  RightsStatus,
  TechnicalCheck,
  UserRole,
  NarratorProfileStatus,
  FinalBrief,
  ProposalVoteValue,
  ReviewDecision,
  RevisionStatus,
  ProcessingFinding,
  MasterFileRequirements,
} from '@nava/domain';

export interface PublicUser {
  id: string;
  displayName: string;
  initials: string;
  isNarrator: boolean;
  avatarUrl?: string | null;
}

export interface Me {
  id: string;
  phone: string;
  displayName: string;
  initials: string;
  avatarUrl?: string | null;
  roles: UserRole[];
  status: string;
  narratorStatus: NarratorProfileStatus;
  permissions: string[];
  isStaff: boolean;
  createdAt: string;
}

export interface BookCard {
  id: string;
  title: string;
  author: string;
  translator: string | null;
  coverUrl: string | null;
  coverTone: string | null;
  genres: string[];
  rightsStatus: RightsStatus;
}

export interface CallSummary {
  id: string;
  status: NarratorCallStatus;
  slots: number;
  closesAt: string;
  resultsExpectedAt: string | null;
  daysLeft: number;
}

export interface Progress {
  total: number;
  published: number;
  inReview: number;
  processing: number;
  notUploaded: number;
  needsAction: number;
  percentPublished: number;
  planned: number;
  publishedDurationSec: number;
}

export interface EditionCard {
  id: string;
  bookId: string;
  title: string;
  summary: string;
  tags: string[];
  status: EditionStatus;
  publicationStatus: PublicationStatus;
  stage: BookJourneyStage;
  isOfficial: boolean;
  available: boolean;
  book: BookCard;
  narrators: (PublicUser & { role: string })[];
  rating: { average: number; count: number };
  listenerCount: number;
  progress: Progress;
  call: CallSummary | null;
  price: { amount: number; currency: string; purchasable: boolean; freePreviewEpisodes: number };
  productionDeadline: string | null;
  releaseSchedule: { cadence: string; weekday?: number } | null;
  publishedAt: string | null;
  completedAt: string | null;
  viewer: { entitled: boolean; saved: boolean } | null;
  bookEditionCount?: number;
}

export interface DemandProgress {
  supporters: number;
  target: number;
  remaining: number;
  ratio: number;
  targetReached: boolean;
}

export interface RequestCard {
  id: string;
  bookId: string;
  status: BookRequestStatus;
  stage: BookJourneyStage;
  rightsStatus: RightsStatus;
  rightsNote: string | null;
  demand: DemandProgress;
  editionId: string | null;
  createdAt: string;
  statusChangedAt: string | null;
  milestones: { threshold: number; reachedAt: string; isTarget: boolean }[];
  recentSupporters: PublicUser[];
  viewerSupports: boolean;
  book: BookCard & { publisher: string | null; localPublishedYear: number | null };
}

export interface OptionResult {
  key: string;
  label: string;
  votes: number;
  percent: number;
}

export interface DimensionResult {
  key: string;
  label: string;
  voters: number;
  options: OptionResult[];
  leader: OptionResult | null;
  closeRace: boolean;
}

export interface DirectionView {
  id: string;
  requestId: string;
  bookId: string;
  status: DirectionStatus;
  opensAt: string | null;
  closesAt: string | null;
  votingOpen: boolean;
  voterCount: number;
  dimensions: DimensionResult[];
  communityBrief: { dimensionKey: string; label: string; value: string; optionKeys: string[]; closeRace: boolean }[];
  topProposal: { id: string; title: string; description: string; supportCount: number; author: PublicUser | null } | null;
  proposalCount: number;
  referenceSamples: { id: string; title: string; description: string | null; assetId: string | null; durationSec: number }[];
  finalBrief: FinalBrief | null;
  finalizedAt: string | null;
  publicNote: string | null;
  viewer: { votes: Record<string, string>; participation: { answered: number; total: number; percent: number; complete: boolean } } | null;
}

export interface Proposal {
  id: string;
  directionId: string;
  bookId: string;
  kind: string;
  title: string;
  description: string;
  approach: Record<string, string>;
  optionChoices: Record<string, string>;
  tags: string[];
  sampleAssetId: string | null;
  supportCount: number;
  opposeCount: number;
  commentCount: number;
  includedInBrief: boolean;
  createdAt: string;
  author: PublicUser | null;
  viewerVote: ProposalVoteValue | null;
  isMine: boolean;
}

export interface Review {
  id: string;
  score: number;
  criteria: Record<string, number>;
  review: string | null;
  createdAt: string;
  author: PublicUser | null;
  edition: { id: string; title: string } | null;
}

export interface EpisodePublic {
  id: string;
  number: number;
  title: string;
  durationSec: number;
  listenable: boolean;
  free: boolean;
  publicStage: 'published' | 'processing' | 'recording' | 'upcoming';
  scheduledPublishAt: string | null;
  publishedAt: string | null;
  markers: { atSec: number; label: string }[];
  viewerProgress: { positionSec: number; completed: boolean } | null;
}

export interface EditionPage extends Omit<EditionCard, 'book' | 'viewer'> {
  book: BookCard & { description: string; firstPublishedYear: number | null };
  creativeBrief: FinalBrief | null;
  briefVoterCount: number;
  ratingDistribution: Record<string, number> | null;
  downloadsEnabled: boolean;
  episodes: EpisodePublic[];
  otherEditions: EditionCard[];
  viewer: {
    entitled: boolean;
    saved: boolean;
    resume: { episodeId: string; number: number; positionSec: number } | null;
    following: boolean;
  } | null;
}

export interface BookPage {
  book: BookCard & {
    originalTitle: string | null;
    description: string;
    publisher: string | null;
    firstPublishedYear: number | null;
    localPublishedYear: number | null;
    isbn: string | null;
    rightsNote: string | null;
    language: string;
  };
  rights: { status: RightsStatus; canProduce: boolean; canRequest: boolean };
  editions: EditionCard[];
  counts: { published: number; forming: number; reviews: number; proposals: number };
  request: RequestCard | null;
  direction: DirectionView | null;
  formingEdition: EditionCard | null;
  proposals: Proposal[];
  reviews: Review[];
}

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

export interface NarratorCard {
  id: string;
  displayName: string;
  initials: string;
  avatarUrl?: string | null;
  headline: string | null;
  tags: string[];
  platformVerified: boolean;
  isNew: boolean;
  stats: NarratorStats;
}

export interface Application {
  id: string;
  callId: string;
  status: ApplicationStatus;
  technicalCheck: TechnicalCheck;
  pitch: string;
  auditionDurationSec: number;
  auditionMarkers: { label: string; atSec: number }[];
  supportCount: number;
  commentCount: number;
  createdAt: string;
  narrator: NarratorCard | null;
  proposal: { id: string; title: string; description: string; approach: Record<string, string>; optionChoices: Record<string, string>; tags: string[] } | null;
  briefFit: { matched: number; total: number; ratio: number; matchedItems: string[] };
  viewerSupported: boolean;
}

export interface ApplicationDetail extends Application {
  call: { id: string; status: NarratorCallStatus; slots: number; closesAt: string; auditionTextRef: string | null; maxSupportsPerUser: number };
  edition: { id: string; title: string; bookId: string; creativeBrief: FinalBrief | null };
  supportRank: number | null;
  competingCount: number;
  previousWorks: EditionCard[];
  viewer: { supportsUsed: number; isOwner: boolean; editorialFeedback: string | null } | null;
}

export interface CallView {
  id: string;
  status: NarratorCallStatus;
  slots: number;
  opensAt: string;
  closesAt: string;
  resultsExpectedAt: string | null;
  daysLeft: number;
  auditionText: string | null;
  auditionTextRef: string | null;
  auditionMinSec: number;
  auditionMaxSec: number;
  maxSupportsPerUser: number;
  scoringWeights: Record<string, number> | null;
  stats: { applicants: number; competingAuditions: number; waitingListeners: number };
  slotsFilled: number;
  edition: EditionPage;
  decisionId: string | null;
  viewer: { supportedApplicationIds: string[]; supportsUsed: number; applicationId: string | null; applicationStatus: ApplicationStatus | null } | null;
}

export interface SelectionResult {
  callId: string;
  edition: EditionCard;
  finalizedAt: string;
  publicSummary: string | null;
  publicNote: string | null;
  counts: { proposals: number; auditions: number; supporters: number };
  picks: {
    applicationId: string;
    role: string;
    rationale: string;
    narrator: NarratorCard | null;
    editorialScore: number | null;
    communitySupport: number;
    supportRank: number;
  }[];
}

export interface OpenCall {
  id: string;
  status: NarratorCallStatus;
  slots: number;
  opensAt: string;
  closesAt: string;
  daysLeft: number;
  applicants: number;
  edition: EditionCard;
  affinity: number;
}

export interface Home {
  stats: { activeListeners: number; projectsInProduction: number; publishedEditions: number };
  liveProject: {
    call: CallView;
    applicants: number;
    demand: number;
    topPreferences: { dimension: string; option: string; percent: number }[];
    topAudition: Application | null;
  } | null;
  trending: EditionCard[];
  requests: RequestCard[];
  projects: EditionCard[];
  auditions: ApplicationDetail[];
  nowPlaying: NowPlaying | null;
}

export interface NowPlaying {
  episode: { id: string; number: number; title: string; durationSec: number };
  editionId: string;
  positionSec: number;
}

export interface SearchResult {
  query: string;
  counts: { all: number; books: number; narrators: number; projects: number; available: number; requested: number };
  books: {
    book: BookCard;
    statuses: string[];
    editionCounts: { published: number; forming: number };
    bestRating: { average: number; count: number; editionId: string } | null;
    request: RequestCard | null;
    requestable: boolean;
  }[];
  narrators: NarratorCard[];
  projects: EditionCard[];
  openCall: EditionCard | null;
  suggestions: ({ kind: 'edition'; edition: EditionCard } | { kind: 'request'; request: RequestCard })[];
}

export interface NarratorProfile extends NarratorCard {
  bio: string | null;
  city: string | null;
  samples: { assetId: string; title: string; durationSec: number }[];
  voiceSampleAssetId: string | null;
  followers: number;
  criteria: Record<string, number | null>;
  activeProjects: (
    | { kind: 'competing'; applicationId: string; supportCount: number; call: { id: string; closesAt: string } | null; edition: EditionCard | null }
    | { kind: 'producing'; edition: EditionCard }
  )[];
  works: EditionCard[];
  reviews: { id: string; score: number; review: string; createdAt: string; author: PublicUser | null; edition: { id: string; title: string; bookTitle: string } | null }[];
  viewer: { following: boolean; isSelf: boolean } | null;
}

export interface Grant {
  url: string;
  expiresAt: string;
  durationSec: number;
  markers?: { atSec: number; label: string }[];
  access?: string;
}

export interface Notification {
  id: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link: { type: string; id: string; parentId?: string } | null;
  readAt: string | null;
  createdAt: string;
}

export interface Inbox {
  items: Notification[];
  unread: Partial<Record<NotificationCategory, number>>;
  unreadTotal: number;
  totals: Partial<Record<NotificationCategory, number>>;
}

export interface AccountNarratorProfile {
  bio: string | null;
  headline: string | null;
  city: string | null;
  tags: string[];
  experience: string | null;
  voiceSampleAssetId: string | null;
  identityVerified: boolean;
  identityVerifiedAt?: string | null;
  platformVerified: boolean;
  reviewNote: string | null;
  samples?: { assetId: string; title: string; durationSec: number }[];
  submittedAt?: string | null;
  activatedAt?: string | null;
}

export interface Account {
  id: string;
  displayName: string;
  initials: string;
  avatarUrl?: string | null;
  avatarAssetId?: string | null;
  phone: string;
  phoneMasked: string;
  memberSince: string;
  roles: UserRole[];
  listener: {
    active: boolean;
    stats: {
      creativeProposals: number;
      directionVotes: number;
      editionsListened: number;
      proposalsIncludedInBriefs: number;
    };
  };
  narrator: {
    status: NarratorProfileStatus;
    steps: { voiceSample: boolean; experience: boolean; identity: boolean };
    profile: AccountNarratorProfile;
  };
  preferences: {
    autoplayNext: boolean;
    resumeAcrossDevices: boolean;
    downloadOnWifiOnly: boolean;
    defaultSpeedPercent: number;
  };
}

export interface Library {
  counts: { listening: number; purchased: number; saved: number; followed: number; all: number };
  listening: {
    edition: EditionCard;
    episode: { id: string; number: number; title: string; durationSec: number };
    positionSec: number;
    remainingInEpisodeSec: number;
    totalEpisodes: number;
    updatedAt: string;
  }[];
  purchased: EditionCard[];
  saved: EditionCard[];
  followed: (
    | { kind: 'request'; request: RequestCard; edition: EditionCard | null; viewer: { directionAnswers: number; directionQuestions: number; auditionsSupported: number } }
    | { kind: 'edition'; edition: EditionCard }
    | { kind: 'narrator'; narrator: NarratorCard }
  )[];
}

export interface TeamEpisode {
  id: string;
  number: number;
  title: string;
  sourceLabel: string | null;
  status: EpisodeStatus;
  live: boolean;
  dueDate: string | null;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
  durationSec: number;
  listenerCount: number;
  assignedNarratorIds: string[];
  markers: { atSec: number; label: string }[];
  revision: {
    id: string;
    number: number;
    status: RevisionStatus;
    report: { loudnessBefore: number | null; loudnessAfter: number | null; durationSec: number; sampleRate: number; bitDepth: number | null; format: string; findings: ProcessingFinding[]; error?: string } | null;
    reviewFeedback: string | null;
    reviewDecision: ReviewDecision | null;
    submittedAt: string | null;
    narratorIds: string[];
  } | null;
  processing: { status: string; queuedAt: string; startedAt: string | null } | null;
}

export interface Contract {
  agreementId: string;
  version: number;
  status: string;
  signedAt: string | null;
  narratorPoolBps: number;
  platformBps: number;
  rightsHolderBps: number;
  myShareOfPoolBps: number;
  myEffectiveBps: number;
  sharedWith: PublicUser[];
}

export interface ProductionDashboard {
  edition: EditionCard & { creativeBrief: FinalBrief | null; estimatedDurationSec: number };
  progress: Omit<Progress, 'planned' | 'publishedDurationSec'>;
  contract: Contract | null;
  deadline: string | null;
  reviewer: PublicUser | null;
  releaseSchedule: { cadence: string; weekday?: number } | null;
  episodes: TeamEpisode[];
  messages: { id: string; body: string; createdAt: string; author: PublicUser | null }[];
}

export interface UploadContext {
  episode: TeamEpisode;
  edition: EditionCard;
  requirements: MasterFileRequirements;
  resumableUpload: { id: string; filename: string; receivedBytes: number; totalBytes: number } | null;
  coNarrators: (PublicUser & { role: string })[];
  otherEpisodes: { id: string; number: number; title: string; status: EpisodeStatus; dueDate: string | null }[];
}

export interface StudioOverview {
  displayName: string;
  counts: { activeProductions: number; competingApplications: number };
  kpis: {
    communityCredit: number;
    ratingAverage: number;
    listenersThisMonth: number;
    listenersGrowthPercent: number | null;
    revenueThisMonth: number;
    revenueGrowthPercent: number | null;
  };
  productions: (EditionCard & { role: string | null; nextDue: { number: number; dueDate: string | null; title: string } | null })[];
  revenueByMonth: { month: string; amount: number }[];
  shareNote: Contract | null;
  applications: {
    id: string;
    status: ApplicationStatus;
    supportCount: number;
    supportRank: number | null;
    editorialFeedback: string | null;
    call: { id: string; status: NarratorCallStatus; daysLeft: number; closesAt: string } | null;
    edition: EditionCard | null;
  }[];
  recommendedCalls: OpenCall[];
}

export interface Purchase {
  id: string;
  status: PaymentStatus;
  amount: number;
  editionId: string;
  paidAt: string | null;
  gatewayRefId: string | null;
}

export interface UploadSessionView {
  id: string;
  assetId: string;
  purpose: string;
  filename: string;
  totalBytes: number;
  receivedBytes: number;
  status: string;
  expiresAt: string;
}

export interface CommentView {
  id: string;
  target: string;
  parentId: string | null;
  body: string;
  likeCount: number;
  replyCount: number;
  createdAt: string;
  author: PublicUser | null;
  viewerLiked: boolean;
  isMine: boolean;
  replies?: CommentView[];
}
