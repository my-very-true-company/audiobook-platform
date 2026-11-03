import { Column, Entity, Index } from 'typeorm';
import type { ReputationResult, ReputationSignals } from '@nava/domain';
import { ImmutableEntity } from 'src/shared/entities/base.entity';
import { floatColumn, jsonColumn } from 'src/core/database/columns';

/** Reputation is computed from activity; snapshots keep the inputs for audit. */
@Entity('reputation_snapshots')
@Index(['narratorId', 'createdAt'])
export class ReputationSnapshot extends ImmutableEntity {
  @Column('uuid')
  narratorId: string;

  @Column(floatColumn())
  score: number;

  @Column(jsonColumn())
  signals: ReputationSignals;

  @Column(jsonColumn())
  result: ReputationResult;
}
