import { StateMachine } from '../shared/state-machine';
import { DomainError, invariant } from '../shared/errors';
import { ModerationStatus, isPubliclyVisible } from '../moderation/moderation';
import { CallFacts, NarratorCallConfig, NarratorCallStatus, assertAcceptingApplications } from './narrator-call';

export enum ApplicationStatus {
  SUBMITTED = 'submitted',
  UNDER_REVIEW = 'under_review', // passed technical check, public for community support
  SHORTLISTED = 'shortlisted',
  SELECTED = 'selected',
  REJECTED = 'rejected',
  WITHDRAWN = 'withdrawn',
}

export enum TechnicalCheck {
  PENDING = 'pending',
  PASSED = 'passed',
  FAILED = 'failed',
}

const A = ApplicationStatus;

/** SELECTED and REJECTED are mutually exclusive by construction (single status field). */
export const applicationMachine = new StateMachine<ApplicationStatus>('narrator_application', {
  [A.SUBMITTED]: [A.UNDER_REVIEW, A.REJECTED, A.WITHDRAWN],
  [A.UNDER_REVIEW]: [A.SHORTLISTED, A.REJECTED, A.WITHDRAWN],
  [A.SHORTLISTED]: [A.SELECTED, A.REJECTED, A.WITHDRAWN, A.UNDER_REVIEW],
  [A.SELECTED]: [A.WITHDRAWN], // narrator drops out before production starts
  [A.REJECTED]: [],
  [A.WITHDRAWN]: [],
});

export const COMPETING_STATUSES: readonly ApplicationStatus[] = [A.UNDER_REVIEW, A.SHORTLISTED];

export interface ApplicationFacts {
  id: string;
  narratorId: string;
  status: ApplicationStatus;
  technicalCheck: TechnicalCheck;
  moderationStatus: ModerationStatus;
}

/**
 * A narrator cannot apply twice to the same call. Re-applying after a
 * withdrawal is an explicit, configurable rule.
 */
export function assertCanApply(input: {
  call: CallFacts & Pick<NarratorCallConfig, 'allowReapplyAfterWithdraw'>;
  existing: readonly Pick<ApplicationFacts, 'status'>[];
  isActiveNarrator: boolean;
  isAlreadyNarratorOfEdition: boolean;
  auditionSeconds: number;
  auditionBounds: { min: number; max: number };
  now?: Date;
}): void {
  if (!input.isActiveNarrator) {
    throw new DomainError(
      'FORBIDDEN',
      'application.not_narrator',
      'only users with an active narrator profile can apply',
    );
  }
  assertAcceptingApplications(input.call, input.now);
  invariant(
    !input.isAlreadyNarratorOfEdition,
    'application.already_assigned',
    'you are already a narrator of this edition',
  );
  const blocking = input.existing.filter(
    (a) => !(a.status === A.WITHDRAWN && input.call.allowReapplyAfterWithdraw),
  );
  if (blocking.length > 0) {
    throw new DomainError(
      'CONFLICT',
      'application.duplicate',
      'you have already applied to this narrator call',
    );
  }
  invariant(
    input.auditionSeconds >= input.auditionBounds.min &&
      input.auditionSeconds <= input.auditionBounds.max,
    'application.audition_length',
    `audition must be between ${input.auditionBounds.min} and ${input.auditionBounds.max} seconds`,
    { seconds: input.auditionSeconds },
  );
}

/** Technical QA result decides whether the audition becomes public. */
export function statusAfterTechnicalCheck(result: TechnicalCheck): ApplicationStatus {
  invariant(result !== TechnicalCheck.PENDING, 'application.check_pending', 'check result required');
  return result === TechnicalCheck.PASSED ? A.UNDER_REVIEW : A.REJECTED;
}

export const isCompeting = (a: ApplicationFacts): boolean =>
  COMPETING_STATUSES.includes(a.status) &&
  a.technicalCheck === TechnicalCheck.PASSED &&
  isPubliclyVisible(a.moderationStatus);

/**
 * Community support for auditions: limited per user per call, no self-support,
 * changeable while the call is open.
 */
export function assertCanSupportApplication(input: {
  application: ApplicationFacts;
  callStatus: NarratorCallStatus;
  supporterId: string;
  supportsInCall: number;
  maxSupportsPerUser: number;
  alreadySupporting: boolean;
}): void {
  if (input.application.narratorId === input.supporterId) {
    throw new DomainError(
      'FORBIDDEN',
      'application.self_support',
      'you cannot support your own audition',
    );
  }
  invariant(
    input.callStatus === NarratorCallStatus.OPEN,
    'application.support_closed',
    'support is only possible while the call is open',
  );
  invariant(isCompeting(input.application), 'application.not_competing', 'audition is not competing');
  if (input.alreadySupporting) {
    throw new DomainError('CONFLICT', 'application.already_supported', 'already supported');
  }
  invariant(
    input.supportsInCall < input.maxSupportsPerUser,
    'application.support_limit',
    `you can support at most ${input.maxSupportsPerUser} auditions in this call`,
    { max: input.maxSupportsPerUser },
  );
}

export function assertCanWithdraw(a: ApplicationFacts, actorId: string): void {
  if (a.narratorId !== actorId) {
    throw new DomainError('FORBIDDEN', 'application.not_owner', 'not your application');
  }
  applicationMachine.assert(a.status, A.WITHDRAWN);
}
