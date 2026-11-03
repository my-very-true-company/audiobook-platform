import { StateMachine } from '../shared/state-machine';
import { DomainError, invariant } from '../shared/errors';
import { EditionStatus, PublicationStatus } from '../editions/edition';
import { RightsStatus, assertRightsAllow } from '../catalog/rights';

/**
 * Episode (chapter) workflow. Upload → storage → processing → narrator submits
 * → quality review → publication. PROCESSED sits between processing and review
 * because the narrator completes chapter metadata before submitting.
 *
 * A PUBLISHED episode never becomes silently editable: a new upload requires
 * an explicit revision, and listeners keep hearing the published revision
 * until the new one is approved and published.
 */
export enum EpisodeStatus {
  NOT_STARTED = 'not_started',
  UPLOADED = 'uploaded',
  PROCESSING = 'processing',
  PROCESSING_FAILED = 'processing_failed',
  PROCESSED = 'processed',
  READY_FOR_REVIEW = 'ready_for_review',
  REVISION_REQUIRED = 'revision_required',
  APPROVED = 'approved',
  PUBLISHED = 'published',
  REJECTED = 'rejected',
}

const S = EpisodeStatus;

export const episodeMachine = new StateMachine<EpisodeStatus>('episode', {
  [S.NOT_STARTED]: [S.UPLOADED],
  [S.UPLOADED]: [S.PROCESSING],
  [S.PROCESSING]: [S.PROCESSED, S.PROCESSING_FAILED],
  [S.PROCESSING_FAILED]: [S.PROCESSING /* retry */, S.UPLOADED /* new file */],
  [S.PROCESSED]: [S.READY_FOR_REVIEW, S.UPLOADED /* replace file */],
  [S.READY_FOR_REVIEW]: [S.APPROVED, S.REVISION_REQUIRED, S.REJECTED],
  [S.REVISION_REQUIRED]: [S.UPLOADED],
  [S.APPROVED]: [S.PUBLISHED, S.REVISION_REQUIRED],
  [S.PUBLISHED]: [S.UPLOADED /* explicit new revision only */],
  [S.REJECTED]: [S.UPLOADED],
});

export enum RevisionStatus {
  UPLOADING = 'uploading',
  PROCESSING = 'processing',
  PROCESSING_FAILED = 'processing_failed',
  PROCESSED = 'processed',
  IN_REVIEW = 'in_review',
  CHANGES_REQUESTED = 'changes_requested',
  APPROVED = 'approved',
  PUBLISHED = 'published',
  SUPERSEDED = 'superseded',
  REJECTED = 'rejected',
}

export interface EpisodeFacts {
  id: string;
  number: number;
  status: EpisodeStatus;
  publishedRevisionId: string | null;
  assignedNarratorIds: readonly string[]; // empty = any narrator of the edition
  dueDate: Date | null;
}

export interface ProductionContext {
  editionStatus: EditionStatus;
  publicationStatus: PublicationStatus;
  rightsStatus: RightsStatus;
  activeNarratorIds: readonly string[];
}

const UPLOADABLE_EDITION_STATUSES: readonly EditionStatus[] = [
  EditionStatus.IN_PRODUCTION,
  EditionStatus.UNDER_REVIEW,
  EditionStatus.COMPLETED, // revisions of published episodes
];

/** Only selected (active) narrators of this edition can upload, and only their assigned episodes. */
export function assertCanUpload(
  actorId: string,
  episode: EpisodeFacts,
  ctx: ProductionContext,
  opts: { isRevisionOfPublished?: boolean; revisionReason?: string } = {},
): void {
  if (!ctx.activeNarratorIds.includes(actorId)) {
    throw new DomainError(
      'FORBIDDEN',
      'episode.not_edition_narrator',
      'only selected narrators of this edition can upload production audio',
    );
  }
  if (episode.assignedNarratorIds.length > 0 && !episode.assignedNarratorIds.includes(actorId)) {
    throw new DomainError(
      'FORBIDDEN',
      'episode.not_assigned',
      'this episode is assigned to another narrator',
    );
  }
  invariant(
    UPLOADABLE_EDITION_STATUSES.includes(ctx.editionStatus),
    'episode.edition_not_producing',
    'the edition is not in production',
  );
  invariant(
    ctx.publicationStatus !== PublicationStatus.SUSPENDED &&
      ctx.publicationStatus !== PublicationStatus.WITHDRAWN,
    'episode.edition_suspended',
    'the edition is suspended',
  );
  assertRightsAllow(ctx.rightsStatus, 'produce');

  if (episode.status === S.PUBLISHED) {
    invariant(
      opts.isRevisionOfPublished && (opts.revisionReason ?? '').trim().length >= 5,
      'episode.published_requires_revision',
      'a published episode can only be replaced through an explicit revision with a reason',
    );
  }
  episodeMachine.assert(episode.status, S.UPLOADED);
}

export function assertCanSubmitForReview(actorId: string, episode: EpisodeFacts, ctx: ProductionContext) {
  invariant(
    ctx.activeNarratorIds.includes(actorId),
    'episode.not_edition_narrator',
    'only narrators of this edition can submit episodes',
  );
  episodeMachine.assert(episode.status, S.READY_FOR_REVIEW);
}

export enum ReviewDecision {
  APPROVE = 'approve',
  REQUEST_REVISION = 'request_revision',
  REJECT = 'reject',
}

/** Reviewers cannot review episodes of editions they narrate (conflict of interest). */
export function assertCanReview(
  reviewerId: string,
  episode: EpisodeFacts,
  ctx: ProductionContext,
  decision: ReviewDecision,
  feedback: string | null,
): EpisodeStatus {
  if (ctx.activeNarratorIds.includes(reviewerId)) {
    throw new DomainError(
      'FORBIDDEN',
      'episode.review_conflict',
      'narrators cannot review their own edition',
    );
  }
  const to =
    decision === ReviewDecision.APPROVE
      ? S.APPROVED
      : decision === ReviewDecision.REQUEST_REVISION
        ? S.REVISION_REQUIRED
        : S.REJECTED;
  if (to !== S.APPROVED) {
    invariant(
      feedback && feedback.trim().length >= 5,
      'episode.feedback_required',
      'feedback is required when requesting a revision or rejecting',
    );
  }
  return episodeMachine.assert(episode.status, to);
}

/** A published episode must belong to a published, rights-cleared edition. */
export function assertCanPublishEpisode(episode: EpisodeFacts, ctx: ProductionContext): void {
  episodeMachine.assert(episode.status, S.PUBLISHED);
  invariant(
    ctx.publicationStatus === PublicationStatus.PUBLISHED,
    'episode.edition_not_published',
    'the edition must be published before its episodes',
  );
  assertRightsAllow(ctx.rightsStatus, 'publish');
  invariant(ctx.activeNarratorIds.length >= 1, 'episode.no_narrator', 'edition has no narrator');
}

/** Listener-visible: published content (a revision in progress keeps the old audio live). */
export const isListenable = (e: Pick<EpisodeFacts, 'publishedRevisionId'>): boolean =>
  e.publishedRevisionId !== null;

export interface ProductionProgress {
  total: number;
  published: number;
  inReview: number;
  processing: number;
  notUploaded: number;
  needsAction: number;
  percentPublished: number;
}

const DUE_SOON_MS = 7 * 86_400_000;

/** Progress is derived from episode states — never stored as a free-standing number. */
export function productionProgress(
  episodes: readonly Pick<EpisodeFacts, 'status' | 'publishedRevisionId' | 'dueDate'>[],
  now: Date = new Date(),
): ProductionProgress {
  let published = 0;
  let inReview = 0;
  let processing = 0;
  let notUploaded = 0;
  let needsAction = 0;
  for (const e of episodes) {
    // a published episode under revision is still live for listeners
    if (e.status === S.PUBLISHED || e.publishedRevisionId !== null) published++;
    else if ([S.READY_FOR_REVIEW, S.REVISION_REQUIRED, S.APPROVED].includes(e.status)) inReview++;
    else if ([S.UPLOADED, S.PROCESSING, S.PROCESSING_FAILED, S.PROCESSED].includes(e.status))
      processing++;
    else notUploaded++;

    const dueSoon =
      e.status === S.NOT_STARTED &&
      e.dueDate !== null &&
      e.dueDate.getTime() - now.getTime() < DUE_SOON_MS;
    if (
      [S.REVISION_REQUIRED, S.PROCESSING_FAILED, S.PROCESSED, S.REJECTED].includes(e.status) ||
      dueSoon
    )
      needsAction++;
  }
  const total = episodes.length;
  return {
    total,
    published,
    inReview,
    processing,
    notUploaded,
    needsAction,
    percentPublished: total === 0 ? 0 : Math.round((published / total) * 100),
  };
}

/** On-time delivery ratio, used by narrator reputation (production reliability). */
export function deliveryReliability(
  deliveries: readonly { dueDate: Date | null; submittedAt: Date | null }[],
): number {
  const due = deliveries.filter((d) => d.dueDate && d.submittedAt);
  if (due.length === 0) return 1;
  const onTime = due.filter((d) => d.submittedAt! <= d.dueDate!).length;
  return onTime / due.length;
}
