import { StateMachine } from '../shared/state-machine';
import { invariant } from '../shared/errors';

/**
 * Moderation is a capability shared by every piece of user-generated or
 * platform-managed content. Content is never hard-deleted: REMOVED keeps the
 * row and the full action history for audit.
 */
export enum ModerationStatus {
  VISIBLE = 'visible',
  HIDDEN = 'hidden', // hidden from the public, still visible to its author and staff
  UNDER_REVIEW = 'under_review',
  REJECTED = 'rejected',
  REMOVED = 'removed',
}

export enum ModeratedTarget {
  BOOK = 'book',
  CREATIVE_PROPOSAL = 'creative_proposal',
  NARRATOR_APPLICATION = 'narrator_application',
  COMMENT = 'comment',
  EPISODE = 'episode',
  AUDIO_ASSET = 'audio_asset',
  USER = 'user',
  RATING = 'rating',
}

const M = ModerationStatus;

export const moderationMachine = new StateMachine<ModerationStatus>('moderation', {
  [M.VISIBLE]: [M.HIDDEN, M.UNDER_REVIEW, M.REMOVED],
  [M.HIDDEN]: [M.VISIBLE, M.UNDER_REVIEW, M.REMOVED],
  [M.UNDER_REVIEW]: [M.VISIBLE, M.HIDDEN, M.REJECTED, M.REMOVED],
  [M.REJECTED]: [M.UNDER_REVIEW], // appeal
  [M.REMOVED]: [M.UNDER_REVIEW], // appeal / restore goes through review
});

export const isPubliclyVisible = (s: ModerationStatus): boolean => s === M.VISIBLE;

export function assertModerationReason(to: ModerationStatus, reason: string | null | undefined) {
  if (to === M.VISIBLE) return;
  invariant(
    reason && reason.trim().length >= 3,
    'moderation.reason_required',
    'a reason is required for restrictive moderation actions',
  );
}

/** Auto-escalation: enough distinct user reports move content to UNDER_REVIEW. */
export const REPORTS_FOR_AUTO_REVIEW = 3;

export const shouldAutoReview = (status: ModerationStatus, openReports: number): boolean =>
  status === M.VISIBLE && openReports >= REPORTS_FOR_AUTO_REVIEW;
