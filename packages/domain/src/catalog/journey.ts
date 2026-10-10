import { BookJourneyStage } from './book';
import { RightsStatus, isRightsTerminating } from './rights';
import { BookRequestStatus } from '../demand/book-request';
import { EditionStatus, PublicationStatus } from '../editions/edition';
import { NarratorCallStatus } from '../casting/narrator-call';

/**
 * Projection of real state into the single "journey stage" the product shows
 * for an edition-in-the-making or a request. It is computed, never stored.
 */
export function editionJourneyStage(e: {
  status: EditionStatus;
  publicationStatus: PublicationStatus;
  callStatus: NarratorCallStatus | null;
  rightsStatus: RightsStatus;
}): BookJourneyStage {
  if (isRightsTerminating(e.rightsStatus) || e.publicationStatus === PublicationStatus.SUSPENDED)
    return BookJourneyStage.UNAVAILABLE;
  switch (e.status) {
    case EditionStatus.DRAFT:
      return BookJourneyStage.DIRECTION_ACTIVE;
    case EditionStatus.SELECTION:
      return e.callStatus === NarratorCallStatus.OPEN
        ? BookJourneyStage.CASTING_OPEN
        : BookJourneyStage.SELECTING;
    case EditionStatus.READY_FOR_PRODUCTION:
      return BookJourneyStage.NARRATORS_SELECTED;
    case EditionStatus.IN_PRODUCTION:
      return BookJourneyStage.IN_PRODUCTION;
    case EditionStatus.UNDER_REVIEW:
      return BookJourneyStage.UNDER_REVIEW;
    case EditionStatus.COMPLETED:
      return e.publicationStatus === PublicationStatus.PUBLISHED
        ? BookJourneyStage.COMPLETED
        : BookJourneyStage.UNDER_REVIEW;
    default:
      return BookJourneyStage.UNAVAILABLE;
  }
}

export function requestJourneyStage(r: {
  status: BookRequestStatus;
  supporterCount: number;
  rightsStatus: RightsStatus;
}): BookJourneyStage {
  if (r.status === BookRequestStatus.UNAVAILABLE || isRightsTerminating(r.rightsStatus))
    return BookJourneyStage.UNAVAILABLE;
  switch (r.status) {
    case BookRequestStatus.OPEN:
      return BookJourneyStage.REQUESTED;
    case BookRequestStatus.GATHERING_DEMAND:
      return BookJourneyStage.GATHERING_DEMAND;
    case BookRequestStatus.DIRECTION_ACTIVE:
      return BookJourneyStage.DIRECTION_ACTIVE;
    case BookRequestStatus.NARRATOR_SELECTION:
      return BookJourneyStage.CASTING_OPEN;
    case BookRequestStatus.IN_PRODUCTION:
      return BookJourneyStage.IN_PRODUCTION;
    case BookRequestStatus.FULFILLED:
      return BookJourneyStage.PUBLISHED;
    default:
      return r.supporterCount > 0 ? BookJourneyStage.REQUESTED : BookJourneyStage.NOT_REQUESTED;
  }
}

/** The 6-step public timeline shown on request / direction / casting pages. */
export enum JourneyStep {
  DEMAND = 1,
  DIRECTION = 2,
  CASTING = 3,
  SELECTION = 4,
  PRODUCTION = 5,
  LISTENING = 6,
}

export function journeyStep(stage: BookJourneyStage): JourneyStep {
  switch (stage) {
    case BookJourneyStage.NOT_REQUESTED:
    case BookJourneyStage.REQUESTED:
    case BookJourneyStage.GATHERING_DEMAND:
    case BookJourneyStage.UNAVAILABLE:
      return JourneyStep.DEMAND;
    case BookJourneyStage.DIRECTION_ACTIVE:
      return JourneyStep.DIRECTION;
    case BookJourneyStage.CASTING_OPEN:
      return JourneyStep.CASTING;
    case BookJourneyStage.SELECTING:
      return JourneyStep.SELECTION;
    case BookJourneyStage.NARRATORS_SELECTED:
    case BookJourneyStage.IN_PRODUCTION:
    case BookJourneyStage.UNDER_REVIEW:
      return JourneyStep.PRODUCTION;
    default:
      return JourneyStep.LISTENING;
  }
}
