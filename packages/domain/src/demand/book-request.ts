import { StateMachine } from '../shared/state-machine';
import { DomainError, invariant } from '../shared/errors';
import { RightsStatus, assertRightsAllow } from '../catalog/rights';

/**
 * A BookRequest is the collective demand for the *next* audio edition of a
 * book. It is not an order: supporting it costs nothing and creates no
 * financial obligation. A book has at most one active request at a time; once
 * fulfilled (or closed) a new request can be opened for yet another edition.
 */
export enum BookRequestStatus {
  OPEN = 'open',
  GATHERING_DEMAND = 'gathering_demand',
  DIRECTION_ACTIVE = 'direction_active',
  NARRATOR_SELECTION = 'narrator_selection',
  IN_PRODUCTION = 'in_production',
  FULFILLED = 'fulfilled',
  UNAVAILABLE = 'unavailable',
  CLOSED = 'closed', // closed by the platform (merged, abandoned, policy)
}

const S = BookRequestStatus;

export const bookRequestMachine = new StateMachine<BookRequestStatus>('book_request', {
  [S.OPEN]: [S.GATHERING_DEMAND, S.UNAVAILABLE, S.CLOSED],
  [S.GATHERING_DEMAND]: [S.DIRECTION_ACTIVE, S.UNAVAILABLE, S.CLOSED],
  // a cancelled edition sends the request back to gathering: demand still exists
  [S.DIRECTION_ACTIVE]: [S.NARRATOR_SELECTION, S.GATHERING_DEMAND, S.UNAVAILABLE, S.CLOSED],
  [S.NARRATOR_SELECTION]: [S.IN_PRODUCTION, S.GATHERING_DEMAND, S.UNAVAILABLE, S.CLOSED],
  [S.IN_PRODUCTION]: [S.FULFILLED, S.GATHERING_DEMAND, S.UNAVAILABLE, S.CLOSED],
  [S.FULFILLED]: [],
  [S.UNAVAILABLE]: [S.GATHERING_DEMAND, S.CLOSED],
  [S.CLOSED]: [],
});

export const ACTIVE_REQUEST_STATUSES: readonly BookRequestStatus[] = [
  S.OPEN,
  S.GATHERING_DEMAND,
  S.DIRECTION_ACTIVE,
  S.NARRATOR_SELECTION,
  S.IN_PRODUCTION,
  S.UNAVAILABLE,
];

export const isRequestActive = (status: BookRequestStatus): boolean =>
  ACTIVE_REQUEST_STATUSES.includes(status);

/** Demand rules are configuration, not code constants. */
export interface DemandPolicy {
  /** supporters needed before an OPEN request is considered "gathering" */
  gatheringThreshold: number;
  /** default demand target after which the book is reviewed for production */
  defaultTarget: number;
  /** supporter counts that produce a DemandMilestoneReached event */
  milestones: readonly number[];
}

export const DEFAULT_DEMAND_POLICY: DemandPolicy = {
  gatheringThreshold: 2,
  defaultTarget: 1000,
  milestones: [100, 250, 500, 1000, 1500, 2000, 2500, 5000, 10000],
};

export interface BookRequestFacts {
  status: BookRequestStatus;
  supporterCount: number;
  demandTarget: number;
}

/** Only one active request per book (no duplicate independent production requests). */
export function assertCanOpenRequest(existingStatuses: readonly BookRequestStatus[]): void {
  invariant(
    !existingStatuses.some(isRequestActive),
    'request.already_active',
    'this book already has an active request; support it instead of creating a new one',
  );
}

export function assertCanSupport(request: BookRequestFacts, alreadySupporting: boolean): void {
  invariant(isRequestActive(request.status), 'request.not_active', 'this request is closed');
  if (alreadySupporting) {
    throw new DomainError(
      'CONFLICT',
      'request.already_supported',
      'a user can support the same request only once',
    );
  }
}

export function assertCanWithdrawSupport(request: BookRequestFacts, supporting: boolean): void {
  invariant(isRequestActive(request.status), 'request.not_active', 'this request is closed');
  invariant(supporting, 'request.not_supported', 'you are not supporting this request');
}

/** OPEN → GATHERING_DEMAND happens automatically once enough people join. */
export function statusAfterSupportChange(
  request: BookRequestFacts,
  policy: DemandPolicy = DEFAULT_DEMAND_POLICY,
): BookRequestStatus {
  if (request.status === S.OPEN && request.supporterCount >= policy.gatheringThreshold) {
    return S.GATHERING_DEMAND;
  }
  return request.status;
}

/** Thresholds crossed (upwards) when supporters go from `before` to `after`. */
export function crossedMilestones(
  before: number,
  after: number,
  target: number,
  policy: DemandPolicy = DEFAULT_DEMAND_POLICY,
): number[] {
  if (after <= before) return [];
  const thresholds = [...new Set([...policy.milestones, target])].sort((a, b) => a - b);
  return thresholds.filter((t) => before < t && after >= t);
}

export const demandProgress = (r: Pick<BookRequestFacts, 'supporterCount' | 'demandTarget'>) => ({
  supporters: r.supporterCount,
  target: r.demandTarget,
  remaining: Math.max(0, r.demandTarget - r.supporterCount),
  ratio: r.demandTarget > 0 ? Math.min(1, r.supporterCount / r.demandTarget) : 1,
  targetReached: r.supporterCount >= r.demandTarget,
});

/**
 * Promoting a request to a production candidate (opening creative direction).
 * Requires rights that allow direction, and either the demand target or an
 * explicit editorial override with a justification (kept for audit).
 */
export function assertCanStartDirection(
  request: BookRequestFacts,
  rightsStatus: RightsStatus,
  override?: { reason: string },
): void {
  bookRequestMachine.assert(request.status, S.DIRECTION_ACTIVE);
  assertRightsAllow(rightsStatus, 'open_direction');
  if (request.supporterCount < request.demandTarget) {
    invariant(
      override && override.reason.trim().length >= 10,
      'request.target_not_reached',
      'demand target not reached; an editorial override with a reason is required',
      { supporters: request.supporterCount, target: request.demandTarget },
    );
  }
}

/**
 * Ranking signal for "requested books". Interest only — never treated as
 * guaranteed purchases. Recent momentum counts more than the raw total.
 */
export function demandScore(input: {
  supporterCount: number;
  supportersLast7Days: number;
  demandTarget: number;
}): number {
  const progress = input.demandTarget > 0 ? input.supporterCount / input.demandTarget : 1;
  return input.supporterCount + input.supportersLast7Days * 3 + Math.min(progress, 1) * 100;
}
