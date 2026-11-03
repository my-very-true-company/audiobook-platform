import { Column, Entity, Index, Unique } from 'typeorm';
import { DirectionDimension, DirectionStatus, FinalBrief } from '@nava/domain';
import { BaseEntity } from 'src/shared/entities/base.entity';
import { enumColumn, jsonColumn, textColumn, timestampColumn } from 'src/core/database/columns';

/** Community creative direction for the next edition of a book (one per request). */
@Entity('creative_directions')
export class CreativeDirection extends BaseEntity {
  @Index({ unique: true })
  @Column('uuid')
  requestId: string;

  @Index()
  @Column('uuid')
  bookId: string;

  @Column(enumColumn(DirectionStatus, DirectionStatus.COLLECTING))
  status: DirectionStatus;

  @Column(timestampColumn({ nullable: true }))
  opensAt: Date | null;

  @Column(timestampColumn({ nullable: true }))
  closesAt: Date | null;

  /** copied from the template on creation; can be customized per book */
  @Column(jsonColumn())
  dimensions: DirectionDimension[];

  /** distinct users who voted at least once (cached) */
  @Column({ type: 'integer', default: 0 })
  voterCount: number;

  @Column(jsonColumn({ nullable: true }))
  finalBrief: FinalBrief | null;

  @Column(timestampColumn({ nullable: true }))
  finalizedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  finalizedById: string | null;

  /** public note about what happens next ("شرح نهایی ۲۰ آبان…") */
  @Column(textColumn({ nullable: true }))
  publicNote: string | null;
}

/** One vote per user per dimension; changeable while voting is open. */
@Entity('direction_votes')
@Unique(['directionId', 'userId', 'dimensionKey'])
export class DirectionVote extends BaseEntity {
  @Index()
  @Column('uuid')
  directionId: string;

  @Index()
  @Column('uuid')
  userId: string;

  @Column({ type: 'varchar', length: 40 })
  dimensionKey: string;

  @Column({ type: 'varchar', length: 40 })
  optionKey: string;
}

/** Platform-provided reference recordings that illustrate performance styles. */
@Entity('reference_samples')
export class ReferenceSample extends BaseEntity {
  @Index()
  @Column({ type: 'uuid', nullable: true })
  directionId: string | null;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description: string | null;

  @Column({ type: 'uuid', nullable: true })
  assetId: string | null;

  @Column({ type: 'integer', default: 0 })
  durationSec: number;

  @Column({ type: 'integer', default: 0 })
  sortOrder: number;
}
