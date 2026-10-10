import { StateMachine } from '../shared/state-machine';
import { DomainError } from '../shared/errors';

export enum RightsStatus {
  UNKNOWN = 'unknown', // nobody has looked at it yet
  PENDING_REVIEW = 'pending_review', // rights team is investigating / negotiating
  ELIGIBLE = 'eligible', // can be produced once an agreement is signed
  LICENSED = 'licensed', // an active agreement covers audio production & sale
  PUBLIC_DOMAIN = 'public_domain',
  RESTRICTED = 'restricted', // e.g. exclusive to another publisher, temporarily blocked
  UNAVAILABLE = 'unavailable', // cannot be produced
}

export const rightsMachine = new StateMachine<RightsStatus>('rights', {
  [RightsStatus.UNKNOWN]: [
    RightsStatus.PENDING_REVIEW,
    RightsStatus.PUBLIC_DOMAIN,
    RightsStatus.UNAVAILABLE,
  ],
  [RightsStatus.PENDING_REVIEW]: [
    RightsStatus.ELIGIBLE,
    RightsStatus.LICENSED,
    RightsStatus.PUBLIC_DOMAIN,
    RightsStatus.RESTRICTED,
    RightsStatus.UNAVAILABLE,
  ],
  [RightsStatus.ELIGIBLE]: [
    RightsStatus.LICENSED,
    RightsStatus.PENDING_REVIEW,
    RightsStatus.RESTRICTED,
    RightsStatus.UNAVAILABLE,
  ],
  [RightsStatus.LICENSED]: [
    RightsStatus.PENDING_REVIEW, // agreement expiring / renegotiation
    RightsStatus.RESTRICTED,
    RightsStatus.UNAVAILABLE,
  ],
  [RightsStatus.PUBLIC_DOMAIN]: [RightsStatus.PENDING_REVIEW, RightsStatus.RESTRICTED],
  [RightsStatus.RESTRICTED]: [
    RightsStatus.PENDING_REVIEW,
    RightsStatus.ELIGIBLE,
    RightsStatus.LICENSED,
    RightsStatus.UNAVAILABLE,
  ],
  [RightsStatus.UNAVAILABLE]: [RightsStatus.PENDING_REVIEW],
});

/**
 * Which business capabilities each rights status unlocks. The legal contract
 * structure may evolve; this table is the single place where "is this book
 * clear for X?" is answered. Demand collection is never blocked: requests are
 * kept even for unavailable books (they are leverage in rights negotiations).
 */
export type RightsCapability =
  | 'collect_demand'
  | 'open_direction'
  | 'open_casting'
  | 'produce'
  | 'publish'
  | 'sell';

export const RIGHTS_CAPABILITIES: Readonly<Record<RightsStatus, readonly RightsCapability[]>> = {
  [RightsStatus.UNKNOWN]: ['collect_demand'],
  [RightsStatus.PENDING_REVIEW]: ['collect_demand'],
  [RightsStatus.ELIGIBLE]: ['collect_demand', 'open_direction', 'open_casting'],
  [RightsStatus.LICENSED]: [
    'collect_demand',
    'open_direction',
    'open_casting',
    'produce',
    'publish',
    'sell',
  ],
  [RightsStatus.PUBLIC_DOMAIN]: [
    'collect_demand',
    'open_direction',
    'open_casting',
    'produce',
    'publish',
    'sell',
  ],
  [RightsStatus.RESTRICTED]: ['collect_demand'],
  [RightsStatus.UNAVAILABLE]: ['collect_demand'],
};

export const rightsAllow = (status: RightsStatus, capability: RightsCapability): boolean =>
  RIGHTS_CAPABILITIES[status].includes(capability);

export function assertRightsAllow(status: RightsStatus, capability: RightsCapability): void {
  if (!rightsAllow(status, capability)) {
    throw new DomainError(
      'INVARIANT',
      `rights.${capability}_not_allowed`,
      `book rights status "${status}" does not allow "${capability}"`,
      { rightsStatus: status, capability },
    );
  }
}

/** Statuses that terminate running productions (rights-related termination). */
export const isRightsTerminating = (status: RightsStatus): boolean =>
  status === RightsStatus.RESTRICTED || status === RightsStatus.UNAVAILABLE;

/**
 * A rights agreement is an abstraction over whatever legal document backs the
 * production: a license with a publisher, a public-domain determination, an
 * author's direct permission... Only the business-relevant facts are modeled.
 */
export enum RightsAgreementType {
  PUBLISHER_LICENSE = 'publisher_license',
  AUTHOR_LICENSE = 'author_license',
  ESTATE_LICENSE = 'estate_license',
  PUBLIC_DOMAIN_DETERMINATION = 'public_domain_determination',
}

export enum RightsAgreementStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  EXPIRED = 'expired',
  TERMINATED = 'terminated',
}

export interface RightsAgreementTerms {
  type: RightsAgreementType;
  status: RightsAgreementStatus;
  startsAt: Date | null;
  endsAt: Date | null;
  allowsAudioProduction: boolean;
  allowsSale: boolean;
  allowsDownload: boolean;
  maxEditions: number | null; // null = unlimited editions under this agreement
}

export const agreementIsInForce = (a: RightsAgreementTerms, at: Date = new Date()): boolean =>
  a.status === RightsAgreementStatus.ACTIVE &&
  (!a.startsAt || a.startsAt <= at) &&
  (!a.endsAt || a.endsAt > at);
