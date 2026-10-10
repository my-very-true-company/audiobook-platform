import { RightsStatus } from './rights';

/**
 * Whether the book shows up in the catalog at all. Independent from rights: a
 * book with unavailable rights can still be visible (and requested).
 */
export enum BookAvailability {
  LISTED = 'listed',
  UNLISTED = 'unlisted',
  WITHDRAWN = 'withdrawn',
}

export interface BookFacts {
  id: string;
  title: string;
  rightsStatus: RightsStatus;
  availability: BookAvailability;
}

/**
 * The single public-facing "where is this book" summary, derived from the book,
 * its active request and its editions. The UI shows this as a badge; the badge
 * is a projection of real state, not a state of its own.
 */
export enum BookJourneyStage {
  NOT_REQUESTED = 'not_requested',
  REQUESTED = 'requested', // 01
  GATHERING_DEMAND = 'gathering_demand', // 02
  DIRECTION_ACTIVE = 'direction_active', // 03
  CASTING_OPEN = 'casting_open', // 04
  SELECTING = 'selecting', // 05
  NARRATORS_SELECTED = 'narrators_selected', // 06
  IN_PRODUCTION = 'in_production', // 07
  UNDER_REVIEW = 'under_review', // 08
  PUBLISHED = 'published', // 09
  COMPLETED = 'completed', // 10
  UNAVAILABLE = 'unavailable', // 11
}
