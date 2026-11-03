import { Column, Entity, Index } from 'typeorm';
import { ImmutableEntity } from 'src/shared/entities/base.entity';
import { timestampColumn } from 'src/core/database/columns';

@Entity('otp_challenges')
@Index(['phone', 'createdAt'])
export class OtpChallenge extends ImmutableEntity {
  @Column({ type: 'varchar', length: 20 })
  phone: string;

  @Column({ type: 'varchar', length: 128 })
  codeHash: string;

  @Column(timestampColumn())
  expiresAt: Date;

  @Column({ type: 'integer', default: 0 })
  attempts: number;

  @Column(timestampColumn({ nullable: true }))
  consumedAt: Date | null;
}

/** Refresh-token session; revocable (logout, suspension). */
@Entity('auth_sessions')
export class AuthSession extends ImmutableEntity {
  @Index()
  @Column('uuid')
  userId: string;

  @Column({ type: 'varchar', length: 128 })
  tokenHash: string;

  @Column(timestampColumn())
  expiresAt: Date;

  @Column(timestampColumn({ nullable: true }))
  revokedAt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  userAgent: string | null;
}
