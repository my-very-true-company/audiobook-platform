import { StateMachine } from '../shared/state-machine';
import { DomainError, invariant } from '../shared/errors';

/**
 * A NarratorCall is the production opportunity for one edition: a limited
 * number of narrator slots, an application window and the evaluation rules.
 */
export enum NarratorCallStatus {
  SCHEDULED = 'scheduled',
  OPEN = 'open',
  EVALUATING = 'evaluating',
  FINALIZED = 'finalized',
  CANCELLED = 'cancelled',
}

const C = NarratorCallStatus;

export const narratorCallMachine = new StateMachine<NarratorCallStatus>('narrator_call', {
  [C.SCHEDULED]: [C.OPEN, C.CANCELLED],
  [C.OPEN]: [C.EVALUATING, C.CANCELLED],
  [C.EVALUATING]: [C.FINALIZED, C.OPEN /* extend the window */, C.CANCELLED],
  [C.FINALIZED]: [],
  [C.CANCELLED]: [],
});

export interface NarratorCallConfig {
  slots: number;
  opensAt: Date;
  closesAt: Date;
  maxSupportsPerUser: number;
  auditionMinSeconds: number;
  auditionMaxSeconds: number;
  allowReapplyAfterWithdraw: boolean;
}

export const DEFAULT_CALL_CONFIG: Omit<NarratorCallConfig, 'opensAt' | 'closesAt' | 'slots'> = {
  maxSupportsPerUser: 3,
  auditionMinSeconds: 120,
  auditionMaxSeconds: 300,
  allowReapplyAfterWithdraw: true,
};

export const MAX_SLOTS = 10;

export function assertValidCallConfig(c: NarratorCallConfig): void {
  invariant(
    Number.isInteger(c.slots) && c.slots >= 1 && c.slots <= MAX_SLOTS,
    'call.slots_invalid',
    `narrator slots must be between 1 and ${MAX_SLOTS}`,
  );
  invariant(c.closesAt > c.opensAt, 'call.window_invalid', 'call must close after it opens');
  invariant(c.maxSupportsPerUser >= 1, 'call.supports_invalid', 'max supports must be ≥ 1');
  invariant(
    c.auditionMinSeconds > 0 && c.auditionMaxSeconds >= c.auditionMinSeconds,
    'call.audition_length_invalid',
    'audition length bounds are invalid',
  );
}

export interface CallFacts {
  status: NarratorCallStatus;
  opensAt: Date;
  closesAt: Date;
}

export const isAcceptingApplications = (c: CallFacts, now: Date = new Date()): boolean =>
  c.status === C.OPEN && c.opensAt <= now && c.closesAt > now;

export function assertAcceptingApplications(c: CallFacts, now: Date = new Date()): void {
  if (!isAcceptingApplications(c, now)) {
    throw new DomainError(
      'INVARIANT',
      'call.not_accepting',
      'this narrator call is not accepting applications',
    );
  }
}

export const daysLeft = (c: CallFacts, now: Date = new Date()): number =>
  Math.max(0, Math.ceil((c.closesAt.getTime() - now.getTime()) / 86_400_000));
