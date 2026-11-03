import { invariant } from '../shared/errors';
import { BPS_TOTAL, allocate, assertMinorUnits } from '../shared/money';

/**
 * Revenue sharing. No universal percentage exists: every edition has its own
 * versioned agreement, and every sale stores a snapshot of the agreement terms
 * that applied at that moment. Historical revenue is always recomputed from
 * the snapshot, never from the current agreement.
 */
export enum FeePolicy {
  /** gateway fees are deducted before splitting (everybody bears them pro rata) */
  DEDUCT_FROM_GROSS = 'deduct_from_gross',
  /** the platform absorbs gateway fees from its own share */
  PLATFORM_ABSORBS = 'platform_absorbs',
}

export interface NarratorSplit {
  narratorId: string;
  /** share of the narrator pool, in bps; all splits sum to 10_000 */
  weightBps: number;
}

export interface RevenueShareTerms {
  platformBps: number;
  narratorPoolBps: number;
  rightsHolderBps: number;
  narratorSplits: NarratorSplit[];
  rightsHolderPartyId: string | null;
  rightsHolderName: string | null;
  feePolicy: FeePolicy;
}

export enum AgreementStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  SUPERSEDED = 'superseded',
}

export function assertValidTerms(t: RevenueShareTerms): void {
  const parts = [t.platformBps, t.narratorPoolBps, t.rightsHolderBps];
  invariant(
    parts.every((p) => Number.isInteger(p) && p >= 0),
    'revenue.bps_invalid',
    'shares must be non-negative integers (bps)',
  );
  invariant(
    parts.reduce((a, b) => a + b, 0) === BPS_TOTAL,
    'revenue.bps_sum',
    'platform + narrators + rights holder must equal 100%',
  );
  if (t.narratorPoolBps > 0) {
    invariant(t.narratorSplits.length > 0, 'revenue.no_narrators', 'narrator pool needs narrators');
    invariant(
      t.narratorSplits.every((s) => Number.isInteger(s.weightBps) && s.weightBps > 0),
      'revenue.split_invalid',
      'narrator splits must be positive integers (bps)',
    );
    invariant(
      t.narratorSplits.reduce((a, s) => a + s.weightBps, 0) === BPS_TOTAL,
      'revenue.split_sum',
      'narrator splits must sum to 100% of the narrator pool',
    );
    const ids = t.narratorSplits.map((s) => s.narratorId);
    invariant(new Set(ids).size === ids.length, 'revenue.split_duplicate', 'duplicate narrator');
  }
  if (t.rightsHolderBps > 0) {
    invariant(
      t.rightsHolderPartyId || t.rightsHolderName,
      'revenue.no_rights_holder',
      'a rights-holder share needs a rights holder',
    );
  }
}

/** Default split used when an editor drafts a new agreement (fully editable). */
export const equalNarratorSplits = (narratorIds: readonly string[]): NarratorSplit[] => {
  const weights = allocate(BPS_TOTAL, narratorIds.map(() => 1));
  return narratorIds.map((narratorId, i) => ({ narratorId, weightBps: weights[i] }));
};

export enum LedgerAccountType {
  PLATFORM = 'platform',
  NARRATOR = 'narrator',
  RIGHTS_HOLDER = 'rights_holder',
  PAYMENT_PROVIDER = 'payment_provider',
}

export enum LedgerEntryType {
  SALE_SHARE = 'sale_share',
  PAYMENT_FEE = 'payment_fee',
  REFUND_REVERSAL = 'refund_reversal',
  PAYOUT = 'payout',
  ADJUSTMENT = 'adjustment',
}

export interface DistributionLine {
  accountType: LedgerAccountType;
  accountId: string | null; // narrator id / rights-holder party id; null for platform & provider
  entryType: LedgerEntryType;
  amount: number;
}

export interface SaleDistribution {
  gross: number;
  fee: number;
  netDistributable: number;
  platform: number;
  narrators: { narratorId: string; amount: number }[];
  rightsHolder: number;
  lines: DistributionLine[];
}

/**
 * Deterministic split of one sale. All amounts are integers and the lines
 * always sum to the gross amount (checked).
 */
export function distributeSale(gross: number, fee: number, t: RevenueShareTerms): SaleDistribution {
  assertMinorUnits(gross, 'gross');
  assertMinorUnits(fee, 'fee');
  invariant(gross > 0, 'revenue.gross_positive', 'gross must be positive');
  invariant(fee >= 0 && fee <= gross, 'revenue.fee_range', 'fee must be between 0 and gross');
  assertValidTerms(t);

  const base = t.feePolicy === FeePolicy.DEDUCT_FROM_GROSS ? gross - fee : gross;
  const [platformRaw, pool, rights] = allocate(base, [
    t.platformBps,
    t.narratorPoolBps,
    t.rightsHolderBps,
  ]);
  const platform = t.feePolicy === FeePolicy.PLATFORM_ABSORBS ? platformRaw - fee : platformRaw;

  const narratorAmounts =
    pool > 0 ? allocate(pool, t.narratorSplits.map((s) => s.weightBps)) : t.narratorSplits.map(() => 0);
  const narrators = t.narratorSplits.map((s, i) => ({ narratorId: s.narratorId, amount: narratorAmounts[i] }));

  const lines: DistributionLine[] = [
    { accountType: LedgerAccountType.PLATFORM, accountId: null, entryType: LedgerEntryType.SALE_SHARE, amount: platform },
    ...narrators.map((n) => ({
      accountType: LedgerAccountType.NARRATOR,
      accountId: n.narratorId,
      entryType: LedgerEntryType.SALE_SHARE,
      amount: n.amount,
    })),
    {
      accountType: LedgerAccountType.RIGHTS_HOLDER,
      accountId: t.rightsHolderPartyId,
      entryType: LedgerEntryType.SALE_SHARE,
      amount: rights,
    },
  ];
  if (fee > 0) {
    lines.push({
      accountType: LedgerAccountType.PAYMENT_PROVIDER,
      accountId: null,
      entryType: LedgerEntryType.PAYMENT_FEE,
      amount: fee,
    });
  }
  const filtered = lines.filter((l) => l.amount !== 0);
  const total = filtered.reduce((a, l) => a + l.amount, 0);
  invariant(total === gross, 'revenue.unbalanced', 'distribution does not sum to gross', { total, gross });

  return { gross, fee, netDistributable: gross - fee, platform, narrators, rightsHolder: rights, lines: filtered };
}

/**
 * Full refund: every share line of the original sale is reversed. The gateway
 * fee is not returned by the provider, so the platform absorbs it.
 */
export function refundReversal(original: readonly DistributionLine[]): DistributionLine[] {
  const fee = original
    .filter((l) => l.entryType === LedgerEntryType.PAYMENT_FEE)
    .reduce((a, l) => a + l.amount, 0);
  const reversals: DistributionLine[] = original
    .filter((l) => l.entryType === LedgerEntryType.SALE_SHARE)
    .map((l) => ({ ...l, entryType: LedgerEntryType.REFUND_REVERSAL, amount: -l.amount }));
  if (fee > 0) {
    reversals.push({
      accountType: LedgerAccountType.PLATFORM,
      accountId: null,
      entryType: LedgerEntryType.REFUND_REVERSAL,
      amount: -fee,
    });
  }
  return reversals;
}

export interface LedgerLike {
  accountType: LedgerAccountType;
  accountId: string | null;
  entryType: LedgerEntryType;
  amount: number;
}

/** Balances are always reconstructed from immutable ledger entries. */
export function balanceOf(entries: readonly LedgerLike[], type: LedgerAccountType, id: string | null): number {
  return entries
    .filter((e) => e.accountType === type && e.accountId === id)
    .reduce((a, e) => a + e.amount, 0);
}

export function revenueSummary(entries: readonly LedgerLike[]) {
  const sum = (pred: (e: LedgerLike) => boolean) =>
    entries.filter(pred).reduce((a, e) => a + e.amount, 0);
  const shares = (t: LedgerAccountType) =>
    sum((e) => e.accountType === t && (e.entryType === LedgerEntryType.SALE_SHARE || e.entryType === LedgerEntryType.REFUND_REVERSAL));
  const fees = sum((e) => e.entryType === LedgerEntryType.PAYMENT_FEE);
  const refunds = -sum((e) => e.entryType === LedgerEntryType.REFUND_REVERSAL);
  const platform = shares(LedgerAccountType.PLATFORM);
  const narrators = shares(LedgerAccountType.NARRATOR);
  const rightsHolder = shares(LedgerAccountType.RIGHTS_HOLDER);
  const gross = sum((e) => e.entryType === LedgerEntryType.SALE_SHARE || e.entryType === LedgerEntryType.PAYMENT_FEE);
  return { gross, fees, refunds, netDistributable: platform + narrators + rightsHolder, platform, narrators, rightsHolder };
}

export function assertCanPayout(balance: number, amount: number): void {
  assertMinorUnits(amount, 'payout');
  invariant(amount > 0, 'payout.amount_positive', 'payout must be positive');
  invariant(amount <= balance, 'payout.exceeds_balance', 'payout exceeds available balance', {
    balance,
    amount,
  });
}
