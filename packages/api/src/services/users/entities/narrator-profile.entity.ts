import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { jsonColumn, textColumn, timestampColumn } from 'src/core/database/columns';
import { User } from './user.entity';

/** Narrator identity of a user (same account). Status lives on User.narratorStatus. */
@Entity('narrator_profiles')
export class NarratorProfile {
  @PrimaryColumn('uuid')
  userId: string;

  @OneToOne(() => User, (u) => u.narratorProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column(textColumn({ nullable: true }))
  bio: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  headline: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  city: string | null;

  /** e.g. ["صدای بم", "اجرای نمایشی", "ادبیات روس"] */
  @Column(jsonColumn({ default: () => `'[]'` }))
  tags: string[];

  @Column({ type: 'varchar', length: 36, nullable: true })
  voiceSampleAssetId: string | null;

  @Column(textColumn({ nullable: true }))
  experience: string | null;

  @Column({ type: 'boolean', default: false })
  identityVerified: boolean;

  @Column(timestampColumn({ nullable: true }))
  identityVerifiedAt: Date | null;

  /** "گویندهٔ تأییدشدهٔ نوا" badge, granted by the platform */
  @Column({ type: 'boolean', default: false })
  platformVerified: boolean;

  @Column(timestampColumn({ nullable: true }))
  submittedAt: Date | null;

  @Column(timestampColumn({ nullable: true }))
  activatedAt: Date | null;

  @Column(textColumn({ nullable: true }))
  reviewNote: string | null;

  /** profile voice samples shown publicly (asset ids + titles) */
  @Column(jsonColumn({ default: () => `'[]'` }))
  samples: { assetId: string; title: string; durationSec: number }[];
}
