import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import {
  AgreementStatus,
  DEFAULT_REFUND_POLICY,
  EntitlementSource,
  EntitlementStatus,
  PENDING_ORDER_TTL_MS,
  PaymentStatus,
  assertCanPurchase,
  assertPurchaseGrantsEntitlement,
  assertVerifiedPayment,
  invariant,
  paymentMachine,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { appConfig } from 'src/core/config/app-config';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { PaymentGateway } from 'src/infrastructure/payment/payment-gateway.port';
import { Entitlement, PaymentEvent, PaymentEventType, Purchase } from './entities/commerce.entities';
import { Edition } from '../editions/entities/edition.entities';
import { Book } from '../books/entities/book.entity';
import { RevenueAgreement } from '../finance/entities/finance.entities';
import { FinanceService } from '../finance/finance.service';
import { EditionsQuery } from '../editions/editions.query';

/**
 * Purchases (money) and entitlements (access) are separate aggregates.
 * Only a server-side gateway verification can mark a purchase PAID; only a
 * PAID purchase can grant a purchase entitlement.
 */
@Injectable()
export class CommerceService {
  private readonly cfg = appConfig();

  constructor(
    private readonly uow: UnitOfWork,
    private readonly gateway: PaymentGateway,
    private readonly finance: FinanceService,
    private readonly editionsQuery: EditionsQuery,
    @InjectRepository(Purchase) private readonly purchases: Repository<Purchase>,
    @InjectRepository(Entitlement) private readonly entitlements: Repository<Entitlement>,
    @InjectRepository(PaymentEvent) private readonly paymentEvents: Repository<PaymentEvent>,
  ) {}

  private async hasEntitlement(tx: Tx, userId: string, editionId: string) {
    return tx.repo(Entitlement).exist({ where: { userId, editionId, status: EntitlementStatus.ACTIVE } });
  }

  /** Creates (or reuses) a pending order and returns where to pay. */
  async checkout(actor: AuthUser, editionId: string) {
    const purchase = await this.uow.run(async (tx) => {
      const edition = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      const book = await tx.repo(Book).findOneByOrFail({ id: edition.bookId });
      assertCanPurchase({
        publicationStatus: edition.publicationStatus,
        rightsStatus: book.rightsStatus,
        pricing: edition,
        hasActiveEntitlement: await this.hasEntitlement(tx, actor.id, editionId),
      });
      const agreement = await tx.repo(RevenueAgreement).findOne({ where: { editionId, status: AgreementStatus.ACTIVE } });
      invariant(agreement, 'purchase.no_agreement', 'this edition has no active commercial agreement');

      const pending = await tx.repo(Purchase).findOne({
        where: { userId: actor.id, editionId, status: PaymentStatus.PENDING },
        order: { createdAt: 'DESC' },
      });
      if (pending && pending.expiresAt > new Date() && pending.amount === edition.priceAmount) return pending;
      if (pending) await this.close(tx, pending, PaymentStatus.CANCELLED, PaymentEventType.CANCELLED, null, { reason: 'superseded' });

      const p = await tx.repo(Purchase).save(
        tx.repo(Purchase).create({
          userId: actor.id,
          editionId,
          amount: edition.priceAmount, // price snapshot
          currency: edition.currency,
          status: PaymentStatus.PENDING,
          revenueAgreementId: agreement!.id,
          revenueTermsSnapshot: agreement!.terms, // revenue-share snapshot
          gateway: this.gateway.name,
          expiresAt: new Date(Date.now() + PENDING_ORDER_TTL_MS),
        }),
      );
      tx.emit('AudiobookPurchased', { purchaseId: p.id, userId: actor.id, editionId, amount: p.amount }, actor.id);
      return p;
    });

    if (!purchase.gatewayAuthority) {
      const card = await this.editionsQuery.card(editionId);
      const init = await this.gateway.initiate({
        orderId: purchase.id,
        amount: purchase.amount,
        description: `${card.book.title} — ${card.title}`,
        callbackUrl: `${this.cfg.publicApiUrl}/payments/callback`,
        mobile: actor.phone,
      });
      await this.purchases.update(purchase.id, { gatewayAuthority: init.authority });
      await this.paymentEvents.save({ purchaseId: purchase.id, type: PaymentEventType.INITIATED, payload: { ...init }, actorId: actor.id });
      return { purchaseId: purchase.id, redirectUrl: init.redirectUrl, amount: purchase.amount };
    }
    const initiated = await this.paymentEvents.findOne({
      where: { purchaseId: purchase.id, type: PaymentEventType.INITIATED },
      order: { createdAt: 'DESC' },
    });
    return { purchaseId: purchase.id, redirectUrl: initiated?.payload?.redirectUrl as string, amount: purchase.amount };
  }

  private async close(tx: Tx, p: Purchase, to: PaymentStatus, event: PaymentEventType, actorId: string | null, payload: Record<string, unknown>) {
    p.status = paymentMachine.assert(p.status, to);
    p.closedAt = new Date();
    await tx.repo(Purchase).save(p);
    await tx.repo(PaymentEvent).save({ purchaseId: p.id, type: event, payload, actorId });
  }

  /**
   * Gateway callback. The redirect parameters are untrusted: the order is
   * paid only if the gateway confirms it server-side. Idempotent.
   */
  async handleCallback(authority: string, status: string) {
    const purchase = await must(this.purchases.findOne({ where: { gatewayAuthority: authority } }), 'purchase');
    await this.paymentEvents.save({ purchaseId: purchase.id, type: PaymentEventType.CALLBACK, payload: { authority, status }, actorId: null });
    if (purchase.status !== PaymentStatus.PENDING) return purchase;
    if (status !== 'OK') {
      return this.uow.run(async (tx) => {
        const p = await tx.repo(Purchase).findOneByOrFail({ id: purchase.id });
        await this.close(tx, p, PaymentStatus.FAILED, PaymentEventType.VERIFY_FAILED, null, { status });
        tx.emit('PaymentFailed', { purchaseId: p.id, userId: p.userId, editionId: p.editionId });
        return p;
      });
    }
    return this.verifyAndSettle(purchase.id, null);
  }

  /** Verification with the gateway → PAID → entitlement → ledger, atomically. */
  async verifyAndSettle(purchaseId: string, actorId: string | null) {
    const purchase = await must(this.purchases.findOne({ where: { id: purchaseId } }), 'purchase');
    invariant(purchase.gatewayAuthority, 'payment.no_authority', 'payment was never initiated');
    const result = await this.gateway.verify({ authority: purchase.gatewayAuthority!, amount: purchase.amount });
    return this.uow.run(async (tx) => {
      const p = await tx.repo(Purchase).findOneByOrFail({ id: purchaseId });
      if (p.status === PaymentStatus.PAID) return p;
      if (!result.success) {
        await this.close(tx, p, PaymentStatus.FAILED, PaymentEventType.VERIFY_FAILED, actorId, result.raw);
        tx.emit('PaymentFailed', { purchaseId: p.id, userId: p.userId, editionId: p.editionId });
        return p;
      }
      assertVerifiedPayment({ status: p.status, orderAmount: p.amount, verifiedAmount: result.amount });
      p.status = PaymentStatus.PAID;
      p.paidAt = new Date();
      p.gatewayRefId = result.refId;
      p.cardMask = result.cardMask;
      p.fee = result.fee;
      await tx.repo(Purchase).save(p);
      await tx.repo(PaymentEvent).save({ purchaseId: p.id, type: PaymentEventType.VERIFIED, payload: result.raw, actorId });
      tx.emit('PaymentCompleted', { purchaseId: p.id, userId: p.userId, editionId: p.editionId, amount: p.amount }, actorId);

      await this.grantInTx(tx, p.userId, p.editionId, EntitlementSource.PURCHASE, p.id, null, p.status);
      await this.finance.recordSale(tx, p);
      return p;
    });
  }

  private async grantInTx(
    tx: Tx,
    userId: string,
    editionId: string,
    source: EntitlementSource,
    sourceRef: string | null,
    grantedById: string | null,
    paymentStatus?: PaymentStatus,
  ) {
    if (source === EntitlementSource.PURCHASE) assertPurchaseGrantsEntitlement(paymentStatus!);
    const existing = await tx.repo(Entitlement).findOne({ where: { userId, editionId, status: EntitlementStatus.ACTIVE } });
    if (existing) return existing;
    const e = await tx.repo(Entitlement).save(
      tx.repo(Entitlement).create({ userId, editionId, source, sourceRef, grantedById, status: EntitlementStatus.ACTIVE }),
    );
    tx.emit('EntitlementGranted', { entitlementId: e.id, userId, editionId, source }, grantedById);
    return e;
  }

  /** Refunds are financial operations; access is revoked according to the refund policy. */
  refund(actor: AuthUser, purchaseId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const p = await must(tx.repo(Purchase).findOne({ where: { id: purchaseId } }), 'purchase');
      await this.close(tx, p, PaymentStatus.REFUNDED, PaymentEventType.REFUNDED, actor.id, { reason });
      p.refundReason = reason;
      await tx.repo(Purchase).save(p);
      await this.finance.recordRefund(tx, p);
      tx.emit('PurchaseRefunded', { purchaseId: p.id, userId: p.userId, editionId: p.editionId, amount: p.amount }, actor.id);
      if (DEFAULT_REFUND_POLICY.revokeEntitlementOnRefund) {
        const ents = await tx.repo(Entitlement).find({
          where: { userId: p.userId, editionId: p.editionId, source: EntitlementSource.PURCHASE, sourceRef: p.id, status: EntitlementStatus.ACTIVE },
        });
        for (const e of ents) {
          e.status = EntitlementStatus.REVOKED;
          e.revokedAt = new Date();
          e.revokeReason = `refund: ${reason}`;
          await tx.repo(Entitlement).save(e);
          tx.emit('EntitlementRevoked', { entitlementId: e.id, userId: e.userId, editionId: e.editionId, reason: 'refund' }, actor.id);
        }
      }
      return p;
    });
  }

  grant(actor: AuthUser, userId: string, editionId: string, reason: string) {
    return this.uow.run((tx) => this.grantInTx(tx, userId, editionId, EntitlementSource.GRANT, reason.slice(0, 120), actor.id));
  }

  revoke(actor: AuthUser, entitlementId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const e = await must(tx.repo(Entitlement).findOne({ where: { id: entitlementId } }), 'entitlement');
      invariant(e.status === EntitlementStatus.ACTIVE, 'entitlement.not_active', 'entitlement is not active');
      e.status = EntitlementStatus.REVOKED;
      e.revokedAt = new Date();
      e.revokeReason = reason;
      await tx.repo(Entitlement).save(e);
      tx.emit('EntitlementRevoked', { entitlementId: e.id, userId: e.userId, editionId: e.editionId, reason }, actor.id);
      return e;
    });
  }

  /** Unpaid orders expire. */
  async expirePending() {
    const stale = await this.purchases.find({ where: { status: PaymentStatus.PENDING, expiresAt: LessThan(new Date()) } });
    for (const s of stale) {
      await this.uow.run(async (tx) => {
        const p = await tx.repo(Purchase).findOneByOrFail({ id: s.id });
        if (p.status === PaymentStatus.PENDING) await this.close(tx, p, PaymentStatus.CANCELLED, PaymentEventType.EXPIRED, null, {});
      });
    }
    return stale.length;
  }

  async mine(userId: string) {
    const rows = await this.purchases.find({ where: { userId }, order: { createdAt: 'DESC' } });
    const cards = await this.editionsQuery.cards(
      rows.length ? await this.purchases.manager.getRepository(Edition).find({ where: { id: In(rows.map((r) => r.editionId)) } }) : [],
    );
    return rows.map((r) => ({
      id: r.id,
      amount: r.amount,
      currency: r.currency,
      status: r.status,
      createdAt: r.createdAt,
      paidAt: r.paidAt,
      gatewayRefId: r.gatewayRefId,
      edition: cards.find((c) => c.id === r.editionId) ?? null,
    }));
  }

  async getForUser(userId: string, purchaseId: string) {
    const p = await must(this.purchases.findOne({ where: { id: purchaseId, userId } }), 'purchase');
    const edition = await this.purchases.manager.getRepository(Edition).findOne({ where: { id: p.editionId } });
    const cards = edition ? await this.editionsQuery.cards([edition]) : [];
    return {
      id: p.id,
      status: p.status,
      amount: p.amount,
      currency: p.currency,
      editionId: p.editionId,
      paidAt: p.paidAt,
      gatewayRefId: p.gatewayRefId,
      createdAt: p.createdAt,
      edition: cards[0] ?? null,
    };
  }

  adminList(status?: PaymentStatus) {
    return this.purchases.find({ where: status ? { status } : {}, order: { createdAt: 'DESC' }, take: 200 });
  }

  async adminDetail(id: string) {
    const p = await must(this.purchases.findOne({ where: { id } }), 'purchase');
    const events = await this.paymentEvents.find({ where: { purchaseId: id }, order: { createdAt: 'ASC' } });
    const entitlements = await this.entitlements.find({ where: { userId: p.userId, editionId: p.editionId } });
    return { purchase: p, events, entitlements };
  }

  userEntitlements(userId: string) {
    return this.entitlements.find({ where: { userId }, order: { createdAt: 'DESC' } });
  }
}
