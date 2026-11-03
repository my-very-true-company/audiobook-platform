import { DomainError, invariant } from '../shared/errors';
import { ModerationStatus, isPubliclyVisible } from '../moderation/moderation';

/**
 * A creative proposal is one possible interpretation of the book. It belongs to
 * a direction process (the "next edition" of a request). Community proposals
 * feed the creative brief; narrator proposals are part of a casting
 * application. A proposal never becomes an Edition by itself.
 */
export enum ProposalKind {
  COMMUNITY = 'community',
  NARRATOR = 'narrator',
}

export enum ProposalVoteValue {
  SUPPORT = 'support',
  OPPOSE = 'oppose',
}

/** Structured approach: one free-text answer per direction dimension + extras. */
export interface ProposalApproach {
  narration?: string;
  performance?: string;
  pacing?: string;
  characters?: string;
  soundDesign?: string;
  music?: string;
  atmosphere?: string;
  voice?: string;
  narratorCount?: string;
}

export interface ProposalFacts {
  authorId: string;
  kind: ProposalKind;
  moderationStatus: ModerationStatus;
}

export const PROPOSAL_LIMITS = {
  titleMax: 120,
  descriptionMin: 20,
  descriptionMax: 2000,
  tagsMax: 6,
};

export function assertValidProposal(input: {
  title: string;
  description: string;
  tags: readonly string[];
}): void {
  invariant(
    input.title.trim().length > 0 && input.title.length <= PROPOSAL_LIMITS.titleMax,
    'proposal.title_invalid',
    'proposal title is required (max 120 chars)',
  );
  const len = input.description.trim().length;
  invariant(
    len >= PROPOSAL_LIMITS.descriptionMin && len <= PROPOSAL_LIMITS.descriptionMax,
    'proposal.description_invalid',
    'proposal description must be 20–2000 characters',
  );
  invariant(input.tags.length <= PROPOSAL_LIMITS.tagsMax, 'proposal.too_many_tags', 'too many tags');
}

/**
 * Voting rules: no self-voting (reputation can't be self-inflated), only on
 * visible proposals, only while the owning process is open.
 */
export function assertCanVoteOnProposal(
  proposal: ProposalFacts,
  voterId: string,
  processOpen: boolean,
): void {
  if (proposal.authorId === voterId) {
    throw new DomainError('FORBIDDEN', 'proposal.self_vote', 'you cannot vote on your own proposal');
  }
  invariant(
    isPubliclyVisible(proposal.moderationStatus),
    'proposal.not_visible',
    'this proposal is not available for voting',
  );
  invariant(processOpen, 'proposal.process_closed', 'voting on proposals is closed');
}

/** Wilson lower bound of the support ratio — robust ranking for "most supported". */
export function proposalRankScore(support: number, oppose: number): number {
  const n = support + oppose;
  if (n === 0) return 0;
  const z = 1.96;
  const p = support / n;
  return (
    (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) /
    (1 + (z * z) / n)
  );
}
