import { invariant } from './errors';

/**
 * Money is always an integer amount in the smallest unit of its currency
 * (IRR = rial). No floating point arithmetic is used for financial values.
 */
export type Currency = 'IRR';

export interface Money {
  amount: number;
  currency: Currency;
}

/** Basis points: 10_000 bps = 100%. All percentages in the finance domain are bps. */
export const BPS_TOTAL = 10_000;

export const assertMinorUnits = (amount: number, label = 'amount'): void => {
  invariant(Number.isSafeInteger(amount), 'money.not_integer', `${label} must be an integer`, {
    amount,
  });
};

/**
 * Splits `total` across `weights` deterministically using the largest-remainder
 * method. The result always sums exactly to `total`. Ties are broken by input
 * order, so the same input always yields the same output (auditability).
 */
export function allocate(total: number, weights: readonly number[]): number[] {
  assertMinorUnits(total, 'total');
  invariant(weights.length > 0, 'money.no_weights', 'allocation needs at least one weight');
  invariant(
    weights.every((w) => Number.isSafeInteger(w) && w >= 0),
    'money.bad_weight',
    'weights must be non-negative integers',
  );
  const weightSum = weights.reduce((a, b) => a + b, 0);
  invariant(weightSum > 0, 'money.zero_weights', 'weights must not all be zero');

  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const raw = weights.map((w) => (abs * w) / weightSum);
  const floors = raw.map(Math.floor);
  let remainder = abs - floors.reduce((a, b) => a + b, 0);

  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);

  for (const { index } of order) {
    if (remainder <= 0) break;
    floors[index] += 1;
    remainder -= 1;
  }
  return floors.map((v) => v * sign);
}

/** Percentage of a basis-point value, for presentation only. */
export const bpsToPercent = (bps: number): number => bps / 100;
