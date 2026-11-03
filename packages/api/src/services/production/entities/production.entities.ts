import { Column, Entity, Index, Unique } from 'typeorm';
import {
  EpisodeStatus,
  ModerationStatus,
  ProcessingFinding,
  ReviewDecision,
  RevisionStatus,
} from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import { enumColumn, jsonColumn, textColumn, timestampColumn } from 'src/core/database/columns';

export interface ChapterMarker {
  atSec: number;
  label: string;
}

/** An episode / chapter of an edition. */
@Entity('episodes')
@Unique(['editionId', 'number'])
export class Episode extends BaseEntity {
  @Index()
  @Column('uuid')
  editionId: string;

  @Column({ type: 'integer' })
  number: number;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  /** where it comes from in the book: "بخش دوم، فصل نهم کتاب" */
  @Column({ type: 'varchar', length: 200, nullable: true })
  sourceLabel: string | null;

  @Index()
  @Column(enumColumn(EpisodeStatus, EpisodeStatus.NOT_STARTED))
  status: EpisodeStatus;

  @Column(timestampColumn({ nullable: true }))
  dueDate: Date | null;

  @Column(timestampColumn({ nullable: true }))
  scheduledPublishAt: Date | null;

  /** narrators expected on this episode; empty = any narrator of the edition */
  @Column(jsonColumn({ default: () => `'[]'` }))
  assignedNarratorIds: string[];

  /** the revision listeners hear (null = never published) */
  @Column({ type: 'uuid', nullable: true })
  publishedRevisionId: string | null;

  /** the revision currently moving through production */
  @Column({ type: 'uuid', nullable: true })
  activeRevisionId: string | null;

  @Column({ type: 'integer', default: 0 })
  durationSec: number;

  @Column(jsonColumn({ default: () => `'[]'` }))
  markers: ChapterMarker[];

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;

  @Column(timestampColumn({ nullable: true }))
  publishedAt: Date | null;

  @Column({ type: 'integer', default: 0 })
  listenerCount: number;
}

export interface ProcessingReport {
  loudnessBefore: number | null;
  loudnessAfter: number | null;
  durationSec: number;
  sampleRate: number;
  bitDepth: number | null;
  format: string;
  findings: ProcessingFinding[];
  error?: string;
}

/** Versioned audio of an episode. Each upload is a new revision; history is kept. */
@Entity('episode_revisions')
@Unique(['episodeId', 'revisionNumber'])
export class EpisodeRevision extends BaseEntity {
  @Index()
  @Column('uuid')
  episodeId: string;

  @Column({ type: 'integer' })
  revisionNumber: number;

  @Column(enumColumn(RevisionStatus, RevisionStatus.UPLOADING))
  status: RevisionStatus;

  @Column('uuid')
  uploadedById: string;

  @Column({ type: 'uuid', nullable: true })
  originalAssetId: string | null;

  @Column({ type: 'uuid', nullable: true })
  masterAssetId: string | null;

  @Column({ type: 'uuid', nullable: true })
  streamHqAssetId: string | null;

  @Column({ type: 'uuid', nullable: true })
  streamLqAssetId: string | null;

  @Column(jsonColumn({ nullable: true }))
  processingReport: ProcessingReport | null;

  /** narrators performing in this revision (co-narrator credit) */
  @Column(jsonColumn({ default: () => `'[]'` }))
  narratorIds: string[];

  @Column(textColumn({ nullable: true }))
  revisionReason: string | null;

  @Column(timestampColumn({ nullable: true }))
  submittedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  reviewedById: string | null;

  @Column(timestampColumn({ nullable: true }))
  reviewedAt: Date | null;

  @Column(enumColumn(ReviewDecision, undefined, { nullable: true }))
  reviewDecision: ReviewDecision | null;

  @Column(textColumn({ nullable: true }))
  reviewFeedback: string | null;

  @Column(timestampColumn({ nullable: true }))
  publishedAt: Date | null;
}

/** Every episode transition, with who did it and why. */
@Entity('episode_status_changes')
export class EpisodeStatusChange extends ImmutableEntity {
  @Index()
  @Column('uuid')
  episodeId: string;

  @Column(enumColumn(EpisodeStatus))
  fromStatus: EpisodeStatus;

  @Column(enumColumn(EpisodeStatus))
  toStatus: EpisodeStatus;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  @Column(textColumn({ nullable: true }))
  note: string | null;
}

/** Messages between narrators and their quality reviewer ("پیام به ناظر"). */
@Entity('production_messages')
export class ProductionMessage extends ImmutableEntity {
  @Index()
  @Column('uuid')
  editionId: string;

  @Column({ type: 'uuid', nullable: true })
  episodeId: string | null;

  @Column('uuid')
  authorId: string;

  @Column(textColumn())
  body: string;
}
