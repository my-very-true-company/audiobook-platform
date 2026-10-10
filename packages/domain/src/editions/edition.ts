import { StateMachine } from '../shared/state-machine';
import { DomainError, invariant } from '../shared/errors';
import { RightsStatus, assertRightsAllow } from '../catalog/rights';

/**
 * An Edition is one specific interpretation and production of a Book — never
 * "another upload". It has two independent dimensions:
 *  - EditionStatus: where the production is (direction → casting → production → done)
 *  - PublicationStatus: whether listeners can access it (episodic release is
 *    allowed, so an edition can be PUBLISHED while still IN_PRODUCTION)
 */
export enum EditionStatus {
  DRAFT = 'draft', // creative direction being shaped
  SELECTION = 'selection', // narrator call open / evaluation
  READY_FOR_PRODUCTION = 'ready_for_production', // narrators chosen, agreements pending
  IN_PRODUCTION = 'in_production',
  UNDER_REVIEW = 'under_review', // all episodes delivered, final edition review
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  ARCHIVED = 'archived',
}

export enum PublicationStatus {
  UNPUBLISHED = 'unpublished',
  PUBLISHED = 'published',
  SUSPENDED = 'suspended', // rights or moderation issue; access paused
  WITHDRAWN = 'withdrawn', // permanently taken off the catalog
}

export enum ReleaseMode {
  EPISODIC = 'episodic', // publish chapters as they are approved
  COMPLETE_ONLY = 'complete_only', // publish only when production is completed
}

const E = EditionStatus;
const P = PublicationStatus;

export const editionMachine = new StateMachine<EditionStatus>('edition', {
  [E.DRAFT]: [E.SELECTION, E.CANCELLED],
  [E.SELECTION]: [E.READY_FOR_PRODUCTION, E.DRAFT, E.CANCELLED],
  [E.READY_FOR_PRODUCTION]: [E.IN_PRODUCTION, E.SELECTION, E.CANCELLED],
  [E.IN_PRODUCTION]: [E.UNDER_REVIEW, E.CANCELLED],
  [E.UNDER_REVIEW]: [E.COMPLETED, E.IN_PRODUCTION, E.CANCELLED],
  [E.COMPLETED]: [E.ARCHIVED],
  [E.CANCELLED]: [E.ARCHIVED],
  [E.ARCHIVED]: [],
});

export const publicationMachine = new StateMachine<PublicationStatus>('edition_publication', {
  [P.UNPUBLISHED]: [P.PUBLISHED, P.WITHDRAWN],
  [P.PUBLISHED]: [P.SUSPENDED, P.WITHDRAWN],
  [P.SUSPENDED]: [P.PUBLISHED, P.WITHDRAWN],
  [P.WITHDRAWN]: [],
});

export const PRODUCING_STATUSES: readonly EditionStatus[] = [
  E.IN_PRODUCTION,
  E.UNDER_REVIEW,
  E.COMPLETED,
];

export const isEditionLive = (s: EditionStatus): boolean =>
  s !== E.CANCELLED && s !== E.ARCHIVED;

export interface EditionFacts {
  status: EditionStatus;
  publicationStatus: PublicationStatus;
  releaseMode: ReleaseMode;
  minEpisodesForRelease: number;
}

/** Normalized interpretation key used to detect uncontrolled duplication. */
export const interpretationKey = (label: string): string =>
  label
    .trim()
    .toLowerCase()
    .replace(/[‌\s]+/g, ' ')
    .replace(/^نسخه[ٔ]?\s*/u, '');

/**
 * A new edition can only be created by an authorized process (editorial, from
 * a request) and must be a materially different interpretation than the
 * live editions of the same book.
 */
export function assertCanCreateEdition(input: {
  rightsStatus: RightsStatus;
  interpretationLabel: string;
  liveEditionLabels: readonly string[];
  requestHasLiveEdition: boolean;
}): void {
  assertRightsAllow(input.rightsStatus, 'open_direction');
  invariant(
    input.interpretationLabel.trim().length >= 3,
    'edition.label_required',
    'an edition needs an interpretation label (e.g. "نسخهٔ سینمایی")',
  );
  invariant(
    !input.requestHasLiveEdition,
    'edition.request_has_edition',
    'this request already has an edition in progress',
  );
  const key = interpretationKey(input.interpretationLabel);
  invariant(
    !input.liveEditionLabels.some((l) => interpretationKey(l) === key),
    'edition.duplicate_interpretation',
    'an edition with the same interpretation already exists for this book',
  );
}

export function assertCanOpenCasting(input: {
  edition: EditionFacts;
  rightsStatus: RightsStatus;
  hasFinalBrief: boolean;
}): void {
  editionMachine.assert(input.edition.status, E.SELECTION);
  assertRightsAllow(input.rightsStatus, 'open_casting');
  invariant(
    input.hasFinalBrief,
    'edition.brief_required',
    'the final creative brief must be published before the narrator call opens',
  );
}

/** Production may only start with rights cleared, narrators assigned and an active agreement. */
export function assertCanStartProduction(input: {
  edition: EditionFacts;
  rightsStatus: RightsStatus;
  activeNarrators: number;
  hasActiveRevenueAgreement: boolean;
  episodeCount: number;
}): void {
  editionMachine.assert(input.edition.status, E.IN_PRODUCTION);
  assertRightsAllow(input.rightsStatus, 'produce');
  invariant(input.activeNarrators >= 1, 'edition.no_narrator', 'at least one narrator is required');
  invariant(
    input.hasActiveRevenueAgreement,
    'edition.no_agreement',
    'an active revenue-sharing agreement is required before production',
  );
  invariant(input.episodeCount >= 1, 'edition.no_episodes', 'plan at least one episode');
}

export interface PublishCheckInput {
  edition: EditionFacts;
  rightsStatus: RightsStatus;
  activeNarrators: number;
  releasableEpisodes: number; // approved or published episodes
  priceIsValid: boolean;
  isModerationBlocked: boolean;
}

/** Returns the unmet publication conditions (empty = publishable). */
export function publicationBlockers(i: PublishCheckInput): string[] {
  const b: string[] = [];
  if (!PRODUCING_STATUSES.includes(i.edition.status)) b.push('not_in_production');
  if (i.edition.releaseMode === ReleaseMode.COMPLETE_ONLY && i.edition.status !== E.COMPLETED)
    b.push('release_requires_completion');
  try {
    assertRightsAllow(i.rightsStatus, 'publish');
  } catch {
    b.push('rights_do_not_allow_publication');
  }
  if (i.activeNarrators < 1) b.push('no_valid_narrator');
  if (i.releasableEpisodes < Math.max(1, i.edition.minEpisodesForRelease))
    b.push('not_enough_approved_episodes');
  if (!i.priceIsValid) b.push('invalid_pricing');
  if (i.isModerationBlocked) b.push('moderation_blocked');
  return b;
}

export function assertCanPublishEdition(i: PublishCheckInput): void {
  publicationMachine.assert(i.edition.publicationStatus, P.PUBLISHED);
  const blockers = publicationBlockers(i);
  if (blockers.length > 0) {
    throw new DomainError(
      'INVARIANT',
      'edition.not_publishable',
      `edition cannot be published: ${blockers.join(', ')}`,
      { blockers },
    );
  }
}

/** An edition is complete only when every planned episode is published. */
export function assertCanComplete(input: {
  edition: EditionFacts;
  totalEpisodes: number;
  publishedEpisodes: number;
}): void {
  editionMachine.assert(input.edition.status, E.COMPLETED);
  invariant(input.totalEpisodes >= 1, 'edition.no_episodes', 'edition has no episodes');
  invariant(
    input.publishedEpisodes === input.totalEpisodes,
    'edition.episodes_pending',
    'all episodes must be published before the edition is completed',
    { total: input.totalEpisodes, published: input.publishedEpisodes },
  );
}

/** Edition is accessible to the public (catalog / playback / sale). */
export const isPubliclyAvailable = (e: Pick<EditionFacts, 'publicationStatus' | 'status'>) =>
  e.publicationStatus === P.PUBLISHED && isEditionLive(e.status);

export interface EditionPricing {
  priceAmount: number; // IRR, 0 = free
  freePreviewEpisodes: number;
  purchasable: boolean;
}

export function assertValidPricing(p: EditionPricing): void {
  invariant(
    Number.isSafeInteger(p.priceAmount) && p.priceAmount >= 0,
    'pricing.price_invalid',
    'price must be a non-negative integer (IRR)',
  );
  invariant(
    Number.isInteger(p.freePreviewEpisodes) && p.freePreviewEpisodes >= 0,
    'pricing.preview_invalid',
    'free preview episodes must be ≥ 0',
  );
  if (p.purchasable) {
    invariant(p.priceAmount > 0, 'pricing.zero_price', 'a purchasable edition needs a price');
  }
}

export enum EditionNarratorStatus {
  ACTIVE = 'active',
  REMOVED = 'removed',
}
