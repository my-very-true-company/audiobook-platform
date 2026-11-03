import { StateMachine } from '../shared/state-machine';
import { DomainError, invariant } from '../shared/errors';
import { assertMinorUnits } from '../shared/money';
import { EditionPricing, PublicationStatus } from '../editions/edition';
import { RightsStatus, assertRightsAllow } from '../catalog/rights';

/**
 * A Purchase is a financial transaction (what was paid). It is deliberately
 * separate from the Entitlement (what the user may consume).
 */
export enum PaymentStatus {
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  REFUNDED = 'refunded',
  CANCELLED = 'cancelled',
}

const P = PaymentStatus;

export const paymentMachine = new StateMachine<PaymentStatus>('payment', {
  [P.PENDING]: [P.PAID, P.FAILED, P.CANCELLED],
  [P.PAID]: [P.REFUNDED],
  [P.FAILED]: [],
  [P.CANCELLED]: [],
  [P.REFUNDED]: [],
});

/** Pending orders that were never paid expire. */
export const PENDING_ORDER_TTL_MS = 30 * 60 * 1000;

export function assertCanPurchase(input: {
  publicationStatus: PublicationStatus;
  rightsStatus: RightsStatus;
  pricing: EditionPricing;
  hasActiveEntitlement: boolean;
}): void {
  invariant(
    input.publicationStatus === PublicationStatus.PUBLISHED,
    'purchase.edition_not_available',
    'this edition is not available for purchase',
  );
  assertRightsAllow(input.rightsStatus, 'sell');
  invariant(input.pricing.purchasable, 'purchase.not_for_sale', 'this edition is not for sale');
  assertMinorUnits(input.pricing.priceAmount, 'price');
  invariant(input.pricing.priceAmount > 0, 'purchase.free_edition', 'free editions need no purchase');
  if (input.hasActiveEntitlement) {
    throw new DomainError('CONFLICT', 'purchase.already_owned', 'you already own this edition');
  }
}

/**
 * The verified gateway result is the only way an order becomes PAID. The
 * amount the gateway confirms must match the order amount exactly.
 */
export function assertVerifiedPayment(input: {
  status: PaymentStatus;
  orderAmount: number;
  verifiedAmount: number;
}): void {
  paymentMachine.assert(input.status, P.PAID);
  invariant(
    input.orderAmount === input.verifiedAmount,
    'payment.amount_mismatch',
    'verified amount does not match order amount',
    { order: input.orderAmount, verified: input.verifiedAmount },
  );
}
