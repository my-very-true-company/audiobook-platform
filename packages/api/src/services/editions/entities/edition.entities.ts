import { Column, Entity, Index, Unique } from 'typeorm';
import {
  EditionNarratorStatus,
  EditionStatus,
  FinalBrief,
  ModerationStatus,
  PublicationStatus,
  ReleaseMode,
} from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import {
  enumColumn,
  floatColumn,
  jsonColumn,
  moneyColumn,
  textColumn,
  timestampColumn,
} from 'src/core/database/columns';

/** One specific interpretation & production of a book. */
@Entity('editions')
@Index(['bookId', 'status'])
export class Edition extends BaseEntity {
  @Column('uuid')
  bookId: string;

  @Column({ type: 'uuid', nullable: true })
  requestId: string | null;

  @Column({ type: 'uuid', nullable: true })
  directionId: string | null;

  /** interpretation label, e.g. "نسخهٔ سینمایی" */
  @Column({ type: 'varchar', length: 120 })
  title: string;

  /** short public description of the interpretation */
  @Column(textColumn({ default: '' }))
  summary: string;

  /** short descriptors shown on cards ("اجرای نمایشی", "دو گوینده") */
  @Column(jsonColumn({ default: () => `'[]'` }))
  tags: string[];

  @Index()
  @Column(enumColumn(EditionStatus, EditionStatus.DRAFT))
  status: EditionStatus;

  @Index()
  @Column(enumColumn(PublicationStatus, PublicationStatus.UNPUBLISHED))
  publicationStatus: PublicationStatus;

  @Column(enumColumn(ReleaseMode, ReleaseMode.EPISODIC))
  releaseMode: ReleaseMode;

  @Column({ type: 'integer', default: 1 })
  minEpisodesForRelease: number;

  /** snapshot of the final creative brief this edition is produced against */
  @Column(jsonColumn({ nullable: true }))
  creativeBrief: FinalBrief | null;

  /** number of listeners whose preferences shaped the brief (shown publicly) */
  @Column({ type: 'integer', default: 0 })
  briefVoterCount: number;

  @Column(moneyColumn())
  priceAmount: number;

  @Column({ type: 'varchar', length: 3, default: 'IRR' })
  currency: string;

  @Column({ type: 'integer', default: 0 })
  freePreviewEpisodes: number;

  @Column({ type: 'boolean', default: false })
  purchasable: boolean;

  @Column({ type: 'boolean', default: false })
  downloadsEnabled: boolean;

  @Column({ type: 'integer', default: 0 })
  plannedEpisodeCount: number;

  @Column({ type: 'integer', default: 0 })
  estimatedDurationSec: number;

  @Column(timestampColumn({ nullable: true }))
  productionDeadline: Date | null;

  /** e.g. { "cadence": "weekly", "weekday": 2 } (2 = Tuesday) */
  @Column(jsonColumn({ nullable: true }))
  releaseSchedule: { cadence: 'weekly' | 'manual'; weekday?: number } | null;

  @Column({ type: 'uuid', nullable: true })
  qualityReviewerId: string | null;

  // ---- read-model caches (recomputed from source records) ----
  @Column(floatColumn())
  ratingAverage: number;

  @Column({ type: 'integer', default: 0 })
  ratingCount: number;

  @Column(jsonColumn({ nullable: true }))
  ratingDistribution: Record<string, number> | null;

  @Column({ type: 'integer', default: 0 })
  listenerCount: number;

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;

  @Column(timestampColumn({ nullable: true }))
  publishedAt: Date | null;

  @Column(timestampColumn({ nullable: true }))
  productionStartedAt: Date | null;

  @Column(timestampColumn({ nullable: true }))
  completedAt: Date | null;

  @Column(textColumn({ nullable: true }))
  statusReason: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;
}

/** Selected narrator of an edition (only these can produce it). */
@Entity('edition_narrators')
@Unique(['editionId', 'userId'])
export class EditionNarrator extends BaseEntity {
  @Index()
  @Column('uuid')
  editionId: string;

  @Index()
  @Column('uuid')
  userId: string;

  /** role in the production: "راوی و وینستون" */
  @Column({ type: 'varchar', length: 120 })
  role: string;

  @Column(enumColumn(EditionNarratorStatus, EditionNarratorStatus.ACTIVE))
  status: EditionNarratorStatus;

  @Column({ type: 'uuid', nullable: true })
  applicationId: string | null;

  @Column({ type: 'integer', default: 0 })
  sortOrder: number;

  @Column(timestampColumn({ nullable: true }))
  removedAt: Date | null;
}

/** Edition lifecycle audit trail (both dimensions). */
@Entity('edition_status_changes')
export class EditionStatusChange extends ImmutableEntity {
  @Index()
  @Column('uuid')
  editionId: string;

  @Column({ type: 'varchar', length: 20 })
  dimension: 'production' | 'publication';

  @Column({ type: 'varchar', length: 40 })
  fromStatus: string;

  @Column({ type: 'varchar', length: 40 })
  toStatus: string;

  @Column(textColumn({ nullable: true }))
  reason: string | null;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;
}
