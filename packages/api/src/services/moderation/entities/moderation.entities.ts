import { Column, Entity, Index, Unique } from 'typeorm';
import { ModeratedTarget, ModerationStatus } from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import { enumColumn, textColumn, timestampColumn } from 'src/core/database/columns';

/** Immutable history of every moderation decision. */
@Entity('moderation_actions')
@Index(['target', 'targetId'])
export class ModerationAction extends ImmutableEntity {
  @Column(enumColumn(ModeratedTarget))
  target: ModeratedTarget;

  @Column('uuid')
  targetId: string;

  @Column(enumColumn(ModerationStatus))
  fromStatus: ModerationStatus;

  @Column(enumColumn(ModerationStatus))
  toStatus: ModerationStatus;

  @Column(textColumn({ nullable: true }))
  reason: string | null;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;
}

export enum ReportStatus {
  OPEN = 'open',
  RESOLVED = 'resolved',
  DISMISSED = 'dismissed',
}

@Entity('content_reports')
@Unique(['target', 'targetId', 'reporterId'])
export class ContentReport extends BaseEntity {
  @Column(enumColumn(ModeratedTarget))
  target: ModeratedTarget;

  @Index()
  @Column('uuid')
  targetId: string;

  @Column('uuid')
  reporterId: string;

  @Column(textColumn())
  reason: string;

  @Column(enumColumn(ReportStatus, ReportStatus.OPEN))
  status: ReportStatus;

  @Column({ type: 'uuid', nullable: true })
  resolvedById: string | null;

  @Column(timestampColumn({ nullable: true }))
  resolvedAt: Date | null;
}
