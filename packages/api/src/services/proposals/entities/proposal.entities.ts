import { Column, Entity, Index, Unique } from 'typeorm';
import { ModerationStatus, ProposalKind, ProposalVoteValue } from '@nava/domain';
import type { ProposalApproach } from '@nava/domain';
import { BaseEntity } from 'src/shared/entities/base.entity';
import { enumColumn, jsonColumn, textColumn } from 'src/core/database/columns';

/** An interpretation of the book. Belongs to a direction process; never becomes an Edition by itself. */
@Entity('creative_proposals')
export class CreativeProposal extends BaseEntity {
  @Index()
  @Column('uuid')
  directionId: string;

  @Column('uuid')
  requestId: string;

  @Index()
  @Column('uuid')
  bookId: string;

  @Index()
  @Column('uuid')
  authorId: string;

  @Column(enumColumn(ProposalKind, ProposalKind.COMMUNITY))
  kind: ProposalKind;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column(textColumn())
  description: string;

  @Column(jsonColumn({ default: () => `'{}'` }))
  approach: ProposalApproach;

  /** structured choices per direction dimension (used to compute brief fit) */
  @Column(jsonColumn({ default: () => `'{}'` }))
  optionChoices: Record<string, string>;

  @Column(jsonColumn({ default: () => `'[]'` }))
  tags: string[];

  @Column({ type: 'uuid', nullable: true })
  sampleAssetId: string | null;

  @Column({ type: 'integer', default: 0 })
  supportCount: number;

  @Column({ type: 'integer', default: 0 })
  opposeCount: number;

  @Column({ type: 'integer', default: 0 })
  commentCount: number;

  /** set by the editorial team when the proposal shaped the final brief */
  @Column({ type: 'boolean', default: false })
  includedInBrief: boolean;

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;
}

@Entity('proposal_votes')
@Unique(['proposalId', 'userId'])
export class ProposalVote extends BaseEntity {
  @Index()
  @Column('uuid')
  proposalId: string;

  @Index()
  @Column('uuid')
  userId: string;

  @Column(enumColumn(ProposalVoteValue))
  value: ProposalVoteValue;
}
