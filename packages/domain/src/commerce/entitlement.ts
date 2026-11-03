import { invariant } from '../shared/errors';
import { PaymentStatus } from './purchase';
import { isPubliclyAvailable, EditionStatus, PublicationStatus } from '../editions/edition';
import { ModerationStatus } from '../moderation/moderation';

/**
 * An Entitlement is the user's right to consume an edition. Sources are
 * explicit so new monetization models (subscriptions, promotions, B2B) can be
 * added as new sources without touching purchases.
 */
export enum EntitlementSource {
  PURCHASE = 'purchase',
  GRANT = 'grant', // staff-granted (support, promotion)
  CONTRIBUTOR = 'contributor', // narrators / reviewers of the edition
}

export enum EntitlementStatus {
  ACTIVE = 'active',
  REVOKED = 'revoked',
}

/** A FAILED (or any non-PAID) payment can never produce a paid entitlement. */
export function assertPurchaseGrantsEntitlement(paymentStatus: PaymentStatus): void {
  invariant(
    paymentStatus === PaymentStatus.PAID,
    'entitlement.payment_not_paid',
    'only a paid purchase can grant an entitlement',
    { paymentStatus },
  );
}

export interface RefundPolicy {
  revokeEntitlementOnRefund: boolean;
}

export const DEFAULT_REFUND_POLICY: RefundPolicy = { revokeEntitlementOnRefund: true };

export enum AccessDenial {
  EDITION_UNAVAILABLE = 'edition_unavailable',
  EPISODE_UNAVAILABLE = 'episode_unavailable',
  NOT_ENTITLED = 'not_entitled',
  LOGIN_REQUIRED = 'login_required',
  DOWNLOADS_DISABLED = 'downloads_disabled',
}

export interface AccessInput {
  userId: string | null;
  edition: { status: EditionStatus; publicationStatus: PublicationStatus; freePreviewEpisodes: number; downloadsEnabled: boolean; priceAmount: number };
  episode: { number: number; listenable: boolean; moderationStatus: ModerationStatus };
  hasActiveEntitlement: boolean;
  /** narrators/reviewers/editors working on this edition can always preview */
  isProductionMember: boolean;
}

export type AccessDecision = { allowed: true; reason: 'free' | 'preview' | 'entitled' | 'production' } | { allowed: false; denial: AccessDenial };

/** The single answer to "may this user stream this episode?" */
export function decideStreamAccess(i: AccessInput): AccessDecision {
  if (i.isProductionMember && i.userId) return { allowed: true, reason: 'production' };
  if (!isPubliclyAvailable(i.edition)) return { allowed: false, denial: AccessDenial.EDITION_UNAVAILABLE };
  if (!i.episode.listenable || i.episode.moderationStatus !== ModerationStatus.VISIBLE)
    return { allowed: false, denial: AccessDenial.EPISODE_UNAVAILABLE };
  if (i.edition.priceAmount === 0) return { allowed: true, reason: 'free' };
  if (i.episode.number <= i.edition.freePreviewEpisodes) return { allowed: true, reason: 'preview' };
  if (!i.userId) return { allowed: false, denial: AccessDenial.LOGIN_REQUIRED };
  if (i.hasActiveEntitlement) return { allowed: true, reason: 'entitled' };
  return { allowed: false, denial: AccessDenial.NOT_ENTITLED };
}

/** Offline downloads require an entitlement (not just a free preview) and the rights to allow it. */
export function decideDownloadAccess(i: AccessInput & { rightsAllowDownload: boolean }): AccessDecision {
  const stream = decideStreamAccess(i);
  if (!stream.allowed) return stream;
  if (!i.edition.downloadsEnabled || !i.rightsAllowDownload)
    return { allowed: false, denial: AccessDenial.DOWNLOADS_DISABLED };
  if (stream.reason === 'preview') return { allowed: false, denial: AccessDenial.NOT_ENTITLED };
  return stream;
}
