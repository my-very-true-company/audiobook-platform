import { Column, Entity, Index, Unique } from 'typeorm';
import { CommentTarget, FollowTarget, ModerationStatus } from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import { enumColumn, floatColumn, jsonColumn, textColumn } from 'src/core/database/columns';

/** Rating of an edition (with optional review text). Never a book or narrator rating directly. */
@Entity('ratings')
@Unique(['editionId', 'userId'])
export class Rating extends BaseEntity {
  @Index()
  @Column('uuid')
  editionId: string;

  /** denormalized for book-level listings ("each review belongs to one edition") */
  @Index()
  @Column('uuid')
  bookId: string;

  @Index()
  @Column('uuid')
  userId: string;

  @Column(floatColumn())
  score: number;

  @Column(jsonColumn({ default: () => `'{}'` }))
  criteria: Record<string, number>;

  @Column(textColumn({ nullable: true }))
  review: string | null;

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;
}

/**
 * Comment with explicit context. Exactly one target foreign key is set, and
 * `target` says which one — the context is never lost.
 */
@Entity('comments')
@Index(['target', 'createdAt'])
export class Comment extends BaseEntity {
  @Column(enumColumn(CommentTarget))
  target: CommentTarget;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  bookId: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  editionId: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  narratorId: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  proposalId: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  applicationId: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  parentId: string | null;

  @Index()
  @Column('uuid')
  authorId: string;

  @Column(textColumn())
  body: string;

  /** social signal only — never used for selection, ranking of auditions or money */
  @Column({ type: 'integer', default: 0 })
  likeCount: number;

  @Column({ type: 'integer', default: 0 })
  replyCount: number;

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;
}

@Entity('comment_likes')
@Unique(['commentId', 'userId'])
export class CommentLike extends ImmutableEntity {
  @Column('uuid')
  commentId: string;

  @Column('uuid')
  userId: string;
}

/** Resume position per episode (synced across devices). */
@Entity('listening_progress')
@Unique(['userId', 'episodeId'])
@Index(['userId', 'editionId'])
export class ListeningProgress extends BaseEntity {
  @Column('uuid')
  userId: string;

  @Column('uuid')
  editionId: string;

  @Column('uuid')
  episodeId: string;

  @Column({ type: 'integer', default: 0 })
  positionSec: number;

  @Column({ type: 'boolean', default: false })
  completed: boolean;
}

/** Daily listening aggregate — the source for listener statistics and rating eligibility. */
@Entity('listening_days')
@Unique(['userId', 'episodeId', 'day'])
@Index(['editionId', 'day'])
export class ListeningDay extends BaseEntity {
  @Column('uuid')
  userId: string;

  @Column('uuid')
  editionId: string;

  @Column('uuid')
  episodeId: string;

  /** YYYY-MM-DD (UTC) */
  @Column({ type: 'varchar', length: 10 })
  day: string;

  @Column({ type: 'integer', default: 0 })
  seconds: number;
}

@Entity('bookmarks')
@Index(['userId', 'editionId'])
export class Bookmark extends BaseEntity {
  @Column('uuid')
  userId: string;

  @Column('uuid')
  editionId: string;

  @Column('uuid')
  episodeId: string;

  @Column({ type: 'integer' })
  positionSec: number;

  @Column({ type: 'varchar', length: 300, nullable: true })
  note: string | null;
}

/** "Saved" editions in the user's library. */
@Entity('library_items')
@Unique(['userId', 'editionId'])
export class LibraryItem extends ImmutableEntity {
  @Index()
  @Column('uuid')
  userId: string;

  @Column('uuid')
  editionId: string;
}

/** Following a request, an edition or a narrator: receives notifications. Not a reputation signal. */
@Entity('follows')
@Unique(['userId', 'targetType', 'targetId'])
@Index(['targetType', 'targetId'])
export class Follow extends ImmutableEntity {
  @Index()
  @Column('uuid')
  userId: string;

  @Column(enumColumn(FollowTarget))
  targetType: FollowTarget;

  @Column('uuid')
  targetId: string;
}
