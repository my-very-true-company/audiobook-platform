import { Column, Entity, Index } from 'typeorm';
import { RightsAgreementStatus, RightsAgreementType, RightsStatus } from '@nava/domain';
import { BaseEntity, ImmutableEntity } from 'src/shared/entities/base.entity';
import { enumColumn, textColumn, timestampColumn } from 'src/core/database/columns';

export enum RightsHolderType {
  PUBLISHER = 'publisher',
  AUTHOR = 'author',
  TRANSLATOR = 'translator',
  ESTATE = 'estate',
  AGENCY = 'agency',
}

/** A party that can hold rights and receive a revenue share. */
@Entity('rights_holders')
export class RightsHolder extends BaseEntity {
  @Column({ type: 'varchar', length: 160 })
  name: string;

  @Column(enumColumn(RightsHolderType, RightsHolderType.PUBLISHER))
  type: RightsHolderType;

  @Column({ type: 'varchar', length: 200, nullable: true })
  contact: string | null;
}

/** Abstraction over whatever legal document clears a book (license, PD determination…). */
@Entity('rights_agreements')
export class RightsAgreement extends BaseEntity {
  @Index()
  @Column('uuid')
  bookId: string;

  @Column({ type: 'uuid', nullable: true })
  rightsHolderId: string | null;

  @Column(enumColumn(RightsAgreementType))
  type: RightsAgreementType;

  @Column(enumColumn(RightsAgreementStatus, RightsAgreementStatus.DRAFT))
  status: RightsAgreementStatus;

  @Column(timestampColumn({ nullable: true }))
  startsAt: Date | null;

  @Column(timestampColumn({ nullable: true }))
  endsAt: Date | null;

  @Column({ type: 'boolean', default: true })
  allowsAudioProduction: boolean;

  @Column({ type: 'boolean', default: true })
  allowsSale: boolean;

  @Column({ type: 'boolean', default: false })
  allowsDownload: boolean;

  @Column({ type: 'integer', nullable: true })
  maxEditions: number | null;

  /** reference to the signed document in the legal archive (never public) */
  @Column({ type: 'varchar', length: 200, nullable: true })
  documentRef: string | null;

  @Column(textColumn({ nullable: true }))
  notes: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;
}

/** Audit trail of rights decisions. */
@Entity('rights_status_changes')
export class RightsStatusChange extends ImmutableEntity {
  @Index()
  @Column('uuid')
  bookId: string;

  @Column(enumColumn(RightsStatus))
  fromStatus: RightsStatus;

  @Column(enumColumn(RightsStatus))
  toStatus: RightsStatus;

  @Column(textColumn())
  reason: string;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;
}
