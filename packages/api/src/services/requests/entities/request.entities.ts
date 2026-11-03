import { Column, Entity, Index, Unique } from 'typeorm';
import { BookRequestStatus } from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import { enumColumn, textColumn, timestampColumn } from 'src/core/database/columns';

/** Collective demand for the next edition of a book. Not an order. */
@Entity('book_requests')
@Index(['bookId', 'status'])
export class BookRequest extends BaseEntity {
  @Column('uuid')
  bookId: string;

  @Index()
  @Column(enumColumn(BookRequestStatus, BookRequestStatus.OPEN))
  status: BookRequestStatus;

  /** cached count of ACTIVE supports (source of truth: request_supports) */
  @Column({ type: 'integer', default: 0 })
  supporterCount: number;

  @Column({ type: 'integer' })
  demandTarget: number;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  /** edition being produced from this request, once one exists */
  @Column({ type: 'uuid', nullable: true })
  editionId: string | null;

  @Column(timestampColumn({ nullable: true }))
  statusChangedAt: Date | null;

  @Column(textColumn({ nullable: true }))
  statusReason: string | null;

  /** editorial override used to start direction below the demand target */
  @Column(textColumn({ nullable: true }))
  overrideReason: string | null;
}

export enum SupportStatus {
  ACTIVE = 'active',
  WITHDRAWN = 'withdrawn',
}

/** One row per (request, user): re-supporting reactivates it, it never duplicates. */
@Entity('request_supports')
@Unique(['requestId', 'userId'])
export class RequestSupport extends BaseEntity {
  @Index()
  @Column('uuid')
  requestId: string;

  @Index()
  @Column('uuid')
  userId: string;

  @Column(enumColumn(SupportStatus, SupportStatus.ACTIVE))
  status: SupportStatus;

  @Column(timestampColumn({ nullable: true }))
  withdrawnAt: Date | null;
}

@Entity('demand_milestones')
@Unique(['requestId', 'threshold'])
export class DemandMilestone extends ImmutableEntity {
  @Column('uuid')
  requestId: string;

  @Column({ type: 'integer' })
  threshold: number;

  @Column({ type: 'boolean', default: false })
  isTarget: boolean;
}
