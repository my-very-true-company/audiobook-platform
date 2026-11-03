import { Column, Entity, Index } from 'typeorm';
import { EntitlementSource, EntitlementStatus, PaymentStatus, RevenueShareTerms } from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import { enumColumn, jsonColumn, moneyColumn, textColumn, timestampColumn } from 'src/core/database/columns';

/** Financial transaction for an edition. Price and revenue terms are frozen at creation. */
@Entity('purchases')
@Index(['userId', 'editionId'])
export class Purchase extends BaseEntity {
  @Column('uuid')
  userId: string;

  @Index()
  @Column('uuid')
  editionId: string;

  @Column(moneyColumn())
  amount: number;

  @Column({ type: 'varchar', length: 3, default: 'IRR' })
  currency: string;

  @Index()
  @Column(enumColumn(PaymentStatus, PaymentStatus.PENDING))
  status: PaymentStatus;

  /** revenue agreement in force at purchase time + full snapshot of its terms */
  @Column({ type: 'uuid', nullable: true })
  revenueAgreementId: string | null;

  @Column(jsonColumn({ nullable: true }))
  revenueTermsSnapshot: RevenueShareTerms | null;

  @Column({ type: 'varchar', length: 30 })
  gateway: string;

  @Index()
  @Column({ type: 'varchar', length: 120, nullable: true })
  gatewayAuthority: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  gatewayRefId: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  cardMask: string | null;

  @Column(moneyColumn())
  fee: number;

  @Column(timestampColumn({ nullable: true }))
  paidAt: Date | null;

  @Column(timestampColumn({ nullable: true }))
  closedAt: Date | null;

  @Column(timestampColumn())
  expiresAt: Date;

  @Column(textColumn({ nullable: true }))
  refundReason: string | null;
}

export enum PaymentEventType {
  INITIATED = 'initiated',
  CALLBACK = 'callback',
  VERIFIED = 'verified',
  VERIFY_FAILED = 'verify_failed',
  CANCELLED = 'cancelled',
  EXPIRED = 'expired',
  REFUNDED = 'refunded',
  MANUAL_RECONCILIATION = 'manual_reconciliation',
}

/** Raw gateway interactions, kept for reconciliation. */
@Entity('payment_events')
export class PaymentEvent extends ImmutableEntity {
  @Index()
  @Column('uuid')
  purchaseId: string;

  @Column(enumColumn(PaymentEventType))
  type: PaymentEventType;

  @Column(jsonColumn({ nullable: true }))
  payload: Record<string, unknown> | null;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;
}

/** The right to consume an edition — separate from how it was obtained. */
@Entity('entitlements')
@Index(['userId', 'editionId', 'status'])
export class Entitlement extends BaseEntity {
  @Column('uuid')
  userId: string;

  @Column('uuid')
  editionId: string;

  @Column(enumColumn(EntitlementSource))
  source: EntitlementSource;

  /** purchase id / grant reference */
  @Column({ type: 'varchar', length: 120, nullable: true })
  sourceRef: string | null;

  @Column(enumColumn(EntitlementStatus, EntitlementStatus.ACTIVE))
  status: EntitlementStatus;

  @Column(timestampColumn({ nullable: true }))
  revokedAt: Date | null;

  @Column(textColumn({ nullable: true }))
  revokeReason: string | null;

  @Column({ type: 'uuid', nullable: true })
  grantedById: string | null;
}
