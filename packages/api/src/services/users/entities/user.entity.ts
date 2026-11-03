import { Column, Entity, Index, OneToOne } from 'typeorm';
import { ModerationStatus, NarratorProfileStatus, UserRole, UserStatus } from '@nava/domain';
import { BaseEntity } from 'src/shared/entities/base.entity';
import { enumColumn, jsonColumn, timestampColumn } from 'src/core/database/columns';
import { NarratorProfile } from './narrator-profile.entity';

/** One unified account: listener, narrator, staff — capabilities, not separate accounts. */
@Entity('users')
export class User extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 20 })
  phone: string;

  @Column({ type: 'varchar', length: 80 })
  displayName: string;

  /** object-storage image asset for the profile photo */
  @Column({ type: 'uuid', nullable: true })
  avatarAssetId: string | null;

  @Column(jsonColumn({ default: () => `'["listener"]'` }))
  roles: UserRole[];

  @Column(enumColumn(UserStatus, UserStatus.ACTIVE))
  status: UserStatus;

  /** denormalized from the narrator profile for fast authorization */
  @Column(enumColumn(NarratorProfileStatus, NarratorProfileStatus.INACTIVE))
  narratorStatus: NarratorProfileStatus;

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;

  @Column(timestampColumn({ nullable: true }))
  lastLoginAt: Date | null;

  @OneToOne(() => NarratorProfile, (p) => p.user)
  narratorProfile?: NarratorProfile;
}
