import { Column, Entity, Index } from 'typeorm';
import { ImmutableEntity } from 'src/shared/entities/base.entity';
import { jsonColumn, timestampColumn } from 'src/core/database/columns';

/** Append-only log of every domain event: audit trail + replay source for projections. */
@Entity('domain_events')
@Index(['type', 'occurredAt'])
export class DomainEventRecord extends ImmutableEntity {
  @Column({ type: 'varchar', length: 80 })
  type: string;

  @Column(jsonColumn())
  payload: Record<string, unknown>;

  @Column({ type: 'varchar', length: 36, nullable: true })
  actorId: string | null;

  @Column(timestampColumn())
  occurredAt: Date;
}
