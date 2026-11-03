import { Column, Entity, Index, Unique } from 'typeorm';
import { NotificationCategory } from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import { enumColumn, jsonColumn, textColumn, timestampColumn } from 'src/core/database/columns';

export interface NotificationLink {
  type: 'book' | 'request' | 'edition' | 'episode' | 'call' | 'application' | 'proposal' | 'direction' | 'purchase' | 'narrator';
  id: string;
  /** optional extra route param, e.g. the book id of an edition */
  parentId?: string;
}

@Entity('notifications')
@Index(['userId', 'createdAt'])
export class Notification extends ImmutableEntity {
  @Column('uuid')
  userId: string;

  @Column(enumColumn(NotificationCategory))
  category: NotificationCategory;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column(textColumn({ default: '' }))
  body: string;

  @Column(jsonColumn({ nullable: true }))
  link: NotificationLink | null;

  /** the domain event that produced it (dedupe + audit) */
  @Column({ type: 'varchar', length: 120, nullable: true })
  dedupeKey: string | null;

  @Column(timestampColumn({ nullable: true }))
  readAt: Date | null;
}

@Entity('notification_preferences')
@Unique(['userId', 'category'])
export class NotificationPreference extends BaseEntity {
  @Column('uuid')
  userId: string;

  @Column(enumColumn(NotificationCategory))
  category: NotificationCategory;

  @Column({ type: 'boolean', default: true })
  inApp: boolean;

  @Column({ type: 'boolean', default: false })
  sms: boolean;

  @Column({ type: 'boolean', default: false })
  email: boolean;
}
