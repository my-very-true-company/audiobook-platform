import { Column, Entity, Index } from 'typeorm';
import { BookAvailability, ModerationStatus, RightsStatus } from '@nava/domain';
import { BaseEntity } from 'src/shared/entities/base.entity';
import { enumColumn, jsonColumn, textColumn } from 'src/core/database/columns';

/** The literary work. Not automatically eligible for production. */
@Entity('books')
export class Book extends BaseEntity {
  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  originalTitle: string | null;

  @Column({ type: 'varchar', length: 160 })
  author: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  translator: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  publisher: string | null;

  @Column({ type: 'integer', nullable: true })
  firstPublishedYear: number | null;

  /** year of the Persian edition (solar hijri), e.g. 1348 */
  @Column({ type: 'integer', nullable: true })
  localPublishedYear: number | null;

  @Column(textColumn({ default: '' }))
  description: string;

  /** public cover image URL (resolved from object storage via `/media/images/:id`) */
  @Column({ type: 'varchar', length: 500, nullable: true })
  coverUrl: string | null;

  /** object-storage image asset for the cover */
  @Column({ type: 'uuid', nullable: true })
  coverAssetId: string | null;

  /** design fallback when there is no cover image: a palette key */
  @Column({ type: 'varchar', length: 30, nullable: true })
  coverTone: string | null;

  @Index()
  @Column({ type: 'varchar', length: 20, nullable: true })
  isbn: string | null;

  @Column(jsonColumn({ default: () => `'{}'` }))
  externalIds: Record<string, string>;

  @Column(jsonColumn({ default: () => `'[]'` }))
  genres: string[];

  @Column({ type: 'varchar', length: 10, default: 'fa' })
  language: string;

  @Index()
  @Column(enumColumn(RightsStatus, RightsStatus.UNKNOWN))
  rightsStatus: RightsStatus;

  /** public explanation shown when production is not possible */
  @Column(textColumn({ nullable: true }))
  rightsNote: string | null;

  @Column(enumColumn(BookAvailability, BookAvailability.LISTED))
  availability: BookAvailability;

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;

  /** normalized title + author + translator for search */
  @Index()
  @Column({ type: 'varchar', length: 600, default: '' })
  searchText: string;
}
