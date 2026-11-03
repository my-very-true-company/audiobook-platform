/**
 * Domain events: facts that happened. They are persisted (audit) and
 * dispatched to subscribers (notifications, analytics, future features such as
 * subscriptions or contests) without the emitting code knowing about them.
 */
export interface DomainEventMap {
  BookRequested: { requestId: string; bookId: string; userId: string };
  RequestSupportWithdrawn: { requestId: string; bookId: string; userId: string };
  DemandIncreased: { requestId: string; bookId: string; supporters: number };
  DemandMilestoneReached: { requestId: string; bookId: string; milestone: number; target: number };
  BookRightsChanged: { bookId: string; from: string; to: string };
  CreativeDirectionOpened: { directionId: string; requestId: string; bookId: string; closesAt: string | null };
  CreativeDirectionFinalized: { directionId: string; requestId: string; bookId: string; editionId: string | null };
  CreativeProposalSubmitted: { proposalId: string; directionId: string; authorId: string };
  EditionCreated: { editionId: string; bookId: string; requestId: string | null };
  NarratorCallOpened: { callId: string; editionId: string; bookId: string; slots: number; closesAt: string };
  NarratorApplicationSubmitted: { applicationId: string; callId: string; narratorId: string };
  NarratorShortlisted: { applicationId: string; callId: string; narratorId: string };
  NarratorSelected: { applicationId: string; callId: string; editionId: string; narratorId: string; role: string };
  NarratorNotSelected: { applicationId: string; callId: string; narratorId: string };
  NarratorSelectionFinalized: { callId: string; editionId: string; narratorIds: string[] };
  EditionProductionStarted: { editionId: string };
  EpisodeUploaded: { episodeId: string; editionId: string; revisionId: string; narratorId: string };
  AudioProcessingCompleted: { episodeId: string | null; assetId: string; revisionId: string | null; warnings: number };
  AudioProcessingFailed: { episodeId: string | null; assetId: string; revisionId: string | null; reason: string };
  EpisodeSubmittedForReview: { episodeId: string; editionId: string };
  EpisodeApproved: { episodeId: string; editionId: string; reviewerId: string };
  EpisodeRevisionRequested: { episodeId: string; editionId: string; reviewerId: string; feedback: string };
  EpisodeRejected: { episodeId: string; editionId: string; reviewerId: string; feedback: string };
  EpisodePublished: { episodeId: string; editionId: string; number: number; title: string };
  EditionPublished: { editionId: string; bookId: string };
  EditionSuspended: { editionId: string; reason: string };
  EditionCompleted: { editionId: string; bookId: string };
  EditionCancelled: { editionId: string; reason: string };
  AudiobookPurchased: { purchaseId: string; userId: string; editionId: string; amount: number };
  PaymentCompleted: { purchaseId: string; userId: string; editionId: string; amount: number };
  PaymentFailed: { purchaseId: string; userId: string; editionId: string };
  PurchaseRefunded: { purchaseId: string; userId: string; editionId: string; amount: number };
  EntitlementGranted: { entitlementId: string; userId: string; editionId: string; source: string };
  EntitlementRevoked: { entitlementId: string; userId: string; editionId: string; reason: string };
  RevenueDistributed: { purchaseId: string; editionId: string; groupId: string; gross: number };
  RatingSubmitted: { ratingId: string; editionId: string; userId: string; score: number };
  CommentPosted: { commentId: string; target: string; targetId: string; authorId: string; parentAuthorId: string | null };
  ContentModerated: { target: string; targetId: string; from: string; to: string };
  NarratorProfileActivated: { userId: string };
}

export type DomainEventType = keyof DomainEventMap;

export interface DomainEvent<T extends DomainEventType = DomainEventType> {
  type: T;
  payload: DomainEventMap[T];
  occurredAt: Date;
  actorId: string | null;
}

export const domainEvent = <T extends DomainEventType>(
  type: T,
  payload: DomainEventMap[T],
  actorId: string | null = null,
): DomainEvent<T> => ({ type, payload, occurredAt: new Date(), actorId });
