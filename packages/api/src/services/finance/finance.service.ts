import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Between, In, IsNull, Repository } from 'typeorm';
import {
  AgreementStatus,
  EditionNarratorStatus,
  LedgerAccountType,
  LedgerEntryType,
  RevenueShareTerms,
  assertCanPayout,
  assertValidTerms,
  balanceOf,
  distributeSale,
  invariant,
  refundReversal,
  revenueSummary,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { LedgerEntry, Payout, PayoutStatus, RevenueAgreement } from './entities/finance.entities';
import { Purchase } from '../commerce/entities/commerce.entities';
import { EditionNarrator } from '../editions/entities/edition.entities';

/**
 * Revenue sharing and the immutable ledger. Agreements are versioned; each
 * sale records the snapshot it was made under, and the ledger is append-only.
 */
@Injectable()
export class FinanceService {
  constructor(
    private readonly uow: UnitOfWork,
    @InjectRepository(RevenueAgreement) private readonly agreements: Repository<RevenueAgreement>,
    @InjectRepository(LedgerEntry) private readonly ledger: Repository<LedgerEntry>,
    @InjectRepository(Payout) private readonly payouts: Repository<Payout>,
  ) {}

  // ---------------- agreements ----------------

  listAgreements(editionId: string) {
    return this.agreements.find({ where: { editionId }, order: { version: 'DESC' } });
  }

  activeAgreement(tx: Tx, editionId: string) {
    return tx
      .repo(RevenueAgreement)
      .findOne({ where: { editionId, status: AgreementStatus.ACTIVE } });
  }

  /** New draft version (copying the latest terms); old versions are never edited. */
  async draft(actor: AuthUser, editionId: string, terms?: RevenueShareTerms, note?: string) {
    const latest = await this.agreements.findOne({
      where: { editionId },
      order: { version: 'DESC' },
    });
    const nextTerms = terms ?? latest?.terms;
    invariant(nextTerms, 'revenue.terms_required', 'terms are required for the first agreement');
    assertValidTerms(nextTerms!);
    return this.agreements.save(
      this.agreements.create({
        editionId,
        version: (latest?.version ?? 0) + 1,
        status: AgreementStatus.DRAFT,
        terms: nextTerms!,
        note: note ?? null,
        createdById: actor.id,
      }),
    );
  }

  async updateDraft(agreementId: string, terms: RevenueShareTerms, note?: string) {
    const a = await must(this.agreements.findOne({ where: { id: agreementId } }), 'agreement');
    invariant(
      a.status === AgreementStatus.DRAFT,
      'revenue.not_draft',
      'only draft agreements can be edited',
    );
    assertValidTerms(terms);
    a.terms = terms;
    if (note !== undefined) a.note = note;
    return this.agreements.save(a);
  }

  /** The narrators' contract signature (recorded by the platform). */
  async markSigned(agreementId: string) {
    const a = await must(this.agreements.findOne({ where: { id: agreementId } }), 'agreement');
    a.signedAt = new Date();
    return this.agreements.save(a);
  }

  /** Activating supersedes the previous version. Future sales use it; past sales don't change. */
  activate(agreementId: string) {
    return this.uow.run(async (tx) => {
      const a = await must(
        tx.repo(RevenueAgreement).findOne({ where: { id: agreementId } }),
        'agreement',
      );
      invariant(
        a.status === AgreementStatus.DRAFT,
        'revenue.not_draft',
        'only drafts can be activated',
      );
      assertValidTerms(a.terms);
      const narrators = await tx.repo(EditionNarrator).find({
        where: { editionId: a.editionId, status: EditionNarratorStatus.ACTIVE },
      });
      const splitIds = a.terms.narratorSplits.map((s) => s.narratorId).sort();
      const activeIds = narrators.map((n) => n.userId).sort();
      invariant(
        JSON.stringify(splitIds) === JSON.stringify(activeIds),
        'revenue.splits_mismatch',
        'narrator splits must cover exactly the active narrators of the edition',
      );
      const current = await this.activeAgreement(tx, a.editionId);
      if (current) {
        current.status = AgreementStatus.SUPERSEDED;
        current.supersededAt = new Date();
        await tx.repo(RevenueAgreement).save(current);
        a.signedAt = a.signedAt ?? current.signedAt;
      }
      a.status = AgreementStatus.ACTIVE;
      a.activatedAt = new Date();
      return tx.repo(RevenueAgreement).save(a);
    });
  }

  // ---------------- ledger ----------------

  private async insert(
    tx: Tx,
    groupId: string,
    purchase: Purchase,
    lines: ReturnType<typeof refundReversal>,
    label: string,
  ) {
    const repo = tx.repo(LedgerEntry);
    await repo.save(
      lines.map((l) =>
        repo.create({
          groupId,
          entryType: l.entryType,
          accountType: l.accountType,
          accountId: l.accountId,
          amount: l.amount,
          currency: purchase.currency,
          editionId: purchase.editionId,
          purchaseId: purchase.id,
          agreementId: purchase.revenueAgreementId,
          description: label,
        }),
      ),
    );
  }

  /** Distribution of a paid purchase, computed from its own terms snapshot. */
  async recordSale(tx: Tx, purchase: Purchase) {
    invariant(
      purchase.revenueTermsSnapshot,
      'revenue.no_snapshot',
      'purchase has no revenue snapshot',
    );
    const exists = await tx
      .repo(LedgerEntry)
      .exist({ where: { purchaseId: purchase.id, entryType: LedgerEntryType.SALE_SHARE } });
    if (exists) return null; // idempotent
    const d = distributeSale(purchase.amount, purchase.fee, purchase.revenueTermsSnapshot!);
    const groupId = randomUUID();
    await this.insert(tx, groupId, purchase, d.lines, 'sale');
    tx.emit('RevenueDistributed', {
      purchaseId: purchase.id,
      editionId: purchase.editionId,
      groupId,
      gross: d.gross,
    });
    return d;
  }

  async recordRefund(tx: Tx, purchase: Purchase) {
    const original = await tx.repo(LedgerEntry).find({
      where: {
        purchaseId: purchase.id,
        entryType: In([LedgerEntryType.SALE_SHARE, LedgerEntryType.PAYMENT_FEE]),
      },
    });
    invariant(original.length > 0, 'revenue.no_sale', 'no sale recorded for this purchase');
    const already = await tx
      .repo(LedgerEntry)
      .exist({ where: { purchaseId: purchase.id, entryType: LedgerEntryType.REFUND_REVERSAL } });
    invariant(!already, 'revenue.already_refunded', 'refund already recorded');
    await this.insert(tx, randomUUID(), purchase, refundReversal(original), 'refund');
  }

  async balance(accountType: LedgerAccountType, accountId: string | null) {
    const rows = await this.ledger.find({
      where: { accountType, accountId: accountId === null ? IsNull() : accountId },
    });
    return balanceOf(rows, accountType, accountId);
  }

  async summary(filter: { editionId?: string; from?: Date; to?: Date }) {
    const where: Record<string, unknown> = {};
    if (filter.editionId) where.editionId = filter.editionId;
    if (filter.from && filter.to) where.createdAt = Between(filter.from, filter.to);
    return revenueSummary(await this.ledger.find({ where }));
  }

  ledgerPage(filter: { editionId?: string; accountId?: string; take?: number }) {
    // Fetch enough lines to cover ~200 transaction groups (a sale is typically 4–5 lines).
    return this.ledger.find({
      where: {
        ...(filter.editionId ? { editionId: filter.editionId } : {}),
        ...(filter.accountId ? { accountId: filter.accountId } : {}),
      },
      order: { createdAt: 'DESC' },
      take: filter.take ?? 800,
    });
  }

  /** Narrator earnings for the studio: balance, per edition, per month. */
  async earnings(narratorId: string) {
    const rows = await this.ledger.find({
      where: { accountType: LedgerAccountType.NARRATOR, accountId: narratorId },
      order: { createdAt: 'ASC' },
    });
    const byEdition = new Map<string, number>();
    for (const r of rows)
      if (r.editionId && r.entryType !== LedgerEntryType.PAYOUT)
        byEdition.set(r.editionId, (byEdition.get(r.editionId) ?? 0) + r.amount);
    return {
      balance: balanceOf(rows, LedgerAccountType.NARRATOR, narratorId),
      lifetime: rows
        .filter((r) => r.entryType !== LedgerEntryType.PAYOUT)
        .reduce((a, r) => a + r.amount, 0),
      paidOut: -rows
        .filter((r) => r.entryType === LedgerEntryType.PAYOUT)
        .reduce((a, r) => a + r.amount, 0),
      byEdition: [...byEdition.entries()].map(([editionId, amount]) => ({ editionId, amount })),
      payouts: await this.payouts.find({
        where: { accountId: narratorId },
        order: { createdAt: 'DESC' },
      }),
    };
  }

  // ---------------- payouts ----------------

  createPayout(actor: AuthUser, accountType: LedgerAccountType, accountId: string, amount: number) {
    return this.uow.run(async (tx) => {
      const rows = await tx.repo(LedgerEntry).find({ where: { accountType, accountId } });
      assertCanPayout(balanceOf(rows, accountType, accountId), amount);
      const payout = await tx.repo(Payout).save(
        tx.repo(Payout).create({
          accountType,
          accountId,
          amount,
          status: PayoutStatus.REQUESTED,
          createdById: actor.id,
        }),
      );
      await tx.repo(LedgerEntry).save(
        tx.repo(LedgerEntry).create({
          groupId: randomUUID(),
          entryType: LedgerEntryType.PAYOUT,
          accountType,
          accountId,
          amount: -amount,
          payoutId: payout.id,
          description: 'payout',
        }),
      );
      return payout;
    });
  }

  async markPayoutPaid(payoutId: string, bankReference: string) {
    const p = await must(this.payouts.findOne({ where: { id: payoutId } }), 'payout');
    invariant(p.status === PayoutStatus.REQUESTED, 'payout.not_requested', 'payout already closed');
    p.status = PayoutStatus.PAID;
    p.paidAt = new Date();
    p.bankReference = bankReference;
    return this.payouts.save(p);
  }

  /** A cancelled payout is reversed by a new ledger entry, never by deleting one. */
  cancelPayout(payoutId: string) {
    return this.uow.run(async (tx) => {
      const p = await must(tx.repo(Payout).findOne({ where: { id: payoutId } }), 'payout');
      invariant(
        p.status === PayoutStatus.REQUESTED,
        'payout.not_requested',
        'payout already closed',
      );
      p.status = PayoutStatus.CANCELLED;
      await tx.repo(Payout).save(p);
      await tx.repo(LedgerEntry).save(
        tx.repo(LedgerEntry).create({
          groupId: randomUUID(),
          entryType: LedgerEntryType.ADJUSTMENT,
          accountType: p.accountType,
          accountId: p.accountId,
          amount: p.amount,
          payoutId: p.id,
          description: 'payout cancelled',
        }),
      );
      return p;
    });
  }

  payoutsList() {
    return this.payouts.find({ order: { createdAt: 'DESC' }, take: 200 });
  }
}
