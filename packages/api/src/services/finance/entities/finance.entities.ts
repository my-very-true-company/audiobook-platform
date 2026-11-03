import { Column, Entity, Index, Unique } from 'typeorm';
import { AgreementStatus, LedgerAccountType, LedgerEntryType } from '@nava/domain';
import type { RevenueShareTerms } from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import { enumColumn, jsonColumn, moneyColumn, textColumn, timestampColumn } from 'src/core/database/columns';

/** Versioned revenue-sharing agreement of an edition. Old versions are never edited. */
@Entity('revenue_agreements')
@Unique(['editionId', 'version'])
export class RevenueAgreement extends BaseEntity {
  @Index()
  @Column('uuid')
  editionId: string;

  @Column({ type: 'integer' })
  version: number;

  @Column(enumColumn(AgreementStatus, AgreementStatus.DRAFT))
  status: AgreementStatus;

  @Column(jsonColumn())
  terms: RevenueShareTerms;

  @Column(timestampColumn({ nullable: true }))
  activatedAt: Date | null;

  @Column(timestampColumn({ nullable: true }))
  supersededAt: Date | null;

  /** narrator contract signature (production may only start once signed) */
  @Column(timestampColumn({ nullable: true }))
  signedAt: Date | null;

  @Column(textColumn({ nullable: true }))
  note: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;
}

/**
 * Immutable ledger. Balances and revenue reports are always reconstructed by
 * summing entries; there is no mutable "totalRevenue" field anywhere.
 */
@Entity('ledger_entries')
@Index(['accountType', 'accountId'])
export class LedgerEntry extends ImmutableEntity {
  /** entries created together (one sale, one refund…) share a group id */
  @Index()
  @Column('uuid')
  groupId: string;

  @Column(enumColumn(LedgerEntryType))
  entryType: LedgerEntryType;

  @Column(enumColumn(LedgerAccountType))
  accountType: LedgerAccountType;

  @Column({ type: 'varchar', length: 36, nullable: true })
  accountId: string | null;

  /** signed integer IRR */
  @Column(moneyColumn())
  amount: number;

  @Column({ type: 'varchar', length: 3, default: 'IRR' })
  currency: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  editionId: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  purchaseId: string | null;

  @Column({ type: 'uuid', nullable: true })
  payoutId: string | null;

  @Column({ type: 'uuid', nullable: true })
  agreementId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;
}

export enum PayoutStatus {
  REQUESTED = 'requested',
  PAID = 'paid',
  CANCELLED = 'cancelled',
}

@Entity('payouts')
export class Payout extends BaseEntity {
  @Column(enumColumn(LedgerAccountType))
  accountType: LedgerAccountType;

  @Index()
  @Column({ type: 'varchar', length: 36 })
  accountId: string;

  @Column(moneyColumn())
  amount: number;

  @Column(enumColumn(PayoutStatus, PayoutStatus.REQUESTED))
  status: PayoutStatus;

  @Column({ type: 'varchar', length: 120, nullable: true })
  bankReference: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @Column(timestampColumn({ nullable: true }))
  paidAt: Date | null;
}
