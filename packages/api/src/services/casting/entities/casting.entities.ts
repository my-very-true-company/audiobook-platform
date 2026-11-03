import { Column, Entity, Index, Unique } from 'typeorm';
import {
  ApplicationStatus,
  ModerationStatus,
  NarratorCallStatus,
  TechnicalCheck,
} from '@nava/domain';
import type { ScoredCandidate, SelectionPick, SelectionScoringConfig } from '@nava/domain';
import { BaseEntity } from 'src/shared/entities/base.entity';
import {
  enumColumn,
  floatColumn,
  jsonColumn,
  textColumn,
  timestampColumn,
} from 'src/core/database/columns';

/** Production opportunity: limited narrator slots for one edition. */
@Entity('narrator_calls')
export class NarratorCall extends BaseEntity {
  @Index()
  @Column('uuid')
  editionId: string;

  @Index()
  @Column(enumColumn(NarratorCallStatus, NarratorCallStatus.SCHEDULED))
  status: NarratorCallStatus;

  @Column({ type: 'integer' })
  slots: number;

  @Column(timestampColumn())
  opensAt: Date;

  @Column(timestampColumn())
  closesAt: Date;

  /** when results are expected to be announced (public info) */
  @Column(timestampColumn({ nullable: true }))
  resultsExpectedAt: Date | null;

  @Column({ type: 'integer', default: 3 })
  maxSupportsPerUser: number;

  @Column({ type: 'integer', default: 120 })
  auditionMinSec: number;

  @Column({ type: 'integer', default: 300 })
  auditionMaxSec: number;

  @Column({ type: 'boolean', default: true })
  allowReapplyAfterWithdraw: boolean;

  /** shared audition text all applicants perform */
  @Column(textColumn({ nullable: true }))
  auditionText: string | null;

  /** where the text comes from: "فصل ۱، صفحهٔ ۱۲" */
  @Column({ type: 'varchar', length: 120, nullable: true })
  auditionTextRef: string | null;

  @Column(jsonColumn({ nullable: true }))
  scoringConfig: SelectionScoringConfig | null;

  @Column(timestampColumn({ nullable: true }))
  finalizedAt: Date | null;
}

export interface AuditionMarker {
  label: string;
  atSec: number;
}

@Entity('narrator_applications')
@Index(['callId', 'narratorId'])
export class NarratorApplication extends BaseEntity {
  @Index()
  @Column('uuid')
  callId: string;

  @Column('uuid')
  editionId: string;

  @Index()
  @Column('uuid')
  narratorId: string;

  /** the narrator's creative proposal (kind = narrator) */
  @Column('uuid')
  proposalId: string;

  @Column({ type: 'uuid', nullable: true })
  auditionAssetId: string | null;

  @Column({ type: 'integer', default: 0 })
  auditionDurationSec: number;

  /** chapters of the audition: "راوی" 0:00, "راسکولنیکف" 0:58 … */
  @Column(jsonColumn({ default: () => `'[]'` }))
  auditionMarkers: AuditionMarker[];

  /** one-line pitch shown on audition cards */
  @Column({ type: 'varchar', length: 300, default: '' })
  pitch: string;

  @Index()
  @Column(enumColumn(ApplicationStatus, ApplicationStatus.SUBMITTED))
  status: ApplicationStatus;

  @Column(enumColumn(TechnicalCheck, TechnicalCheck.PENDING))
  technicalCheck: TechnicalCheck;

  @Column(textColumn({ nullable: true }))
  technicalNote: string | null;

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;

  /** cached count of community supports */
  @Column({ type: 'integer', default: 0 })
  supportCount: number;

  @Column({ type: 'integer', default: 0 })
  commentCount: number;

  /** narrator-declared availability for the production schedule */
  @Column({ type: 'varchar', length: 200, nullable: true })
  availabilityNote: string | null;

  /** editorial estimate 0-1 used by the selection score */
  @Column(floatColumn({ default: 1 }))
  availabilityScore: number;

  /** feedback published to the narrator after the decision */
  @Column(textColumn({ nullable: true }))
  editorialFeedback: string | null;

  @Column(timestampColumn({ nullable: true }))
  statusChangedAt: Date | null;
}

@Entity('application_supports')
@Unique(['applicationId', 'userId'])
@Index(['callId', 'userId'])
export class ApplicationSupport extends BaseEntity {
  @Index()
  @Column('uuid')
  applicationId: string;

  @Column('uuid')
  callId: string;

  @Column('uuid')
  userId: string;
}

/** Platform / editorial evaluation of an audition (0-10 per criterion). */
@Entity('editorial_evaluations')
@Unique(['applicationId', 'reviewerId'])
export class EditorialEvaluation extends BaseEntity {
  @Index()
  @Column('uuid')
  applicationId: string;

  @Column('uuid')
  reviewerId: string;

  @Column(jsonColumn())
  scores: Record<string, number>;

  @Column(floatColumn())
  overall: number;

  @Column(textColumn({ nullable: true }))
  notes: string | null;
}

export enum SelectionDecisionStatus {
  DRAFT = 'draft',
  FINALIZED = 'finalized',
}

/** The selection process outcome, with the ranking and config it was based on (auditable). */
@Entity('selection_decisions')
export class SelectionDecision extends BaseEntity {
  @Index()
  @Column('uuid')
  callId: string;

  @Column(enumColumn(SelectionDecisionStatus, SelectionDecisionStatus.DRAFT))
  status: SelectionDecisionStatus;

  @Column(jsonColumn())
  ranking: ScoredCandidate[];

  @Column(jsonColumn())
  scoringConfig: SelectionScoringConfig;

  @Column(jsonColumn())
  picks: SelectionPick[];

  @Column(textColumn({ nullable: true }))
  overrideReason: string | null;

  /** public summary ("از میان ۸۴ پیشنهاد…") */
  @Column(textColumn({ nullable: true }))
  publicSummary: string | null;

  /** public note about notable non-selections */
  @Column(textColumn({ nullable: true }))
  publicNote: string | null;

  @Column({ type: 'uuid', nullable: true })
  decidedById: string | null;

  @Column(timestampColumn({ nullable: true }))
  finalizedAt: Date | null;
}
