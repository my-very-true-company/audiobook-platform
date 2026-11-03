import { DomainError, invariant } from '../shared/errors';
import { ApplicationStatus, TechnicalCheck } from './narrator-application';
import { NarratorCallStatus } from './narrator-call';

/**
 * Narrator selection is a process, not a boolean. The platform computes a
 * transparent, configurable score; editors make the final decision. The
 * community signal never wins on its own ("most votes" is NOT the rule).
 */
export interface SelectionScoringConfig {
  weights: {
    community: number;
    editorial: number;
    reputation: number;
    briefFit: number;
    availability: number;
  };
  /** editorial gate: candidates below this average (0-10) are not recommended */
  minEditorialScore: number;
  requireTechnicalPass: boolean;
}

export const DEFAULT_SCORING: SelectionScoringConfig = {
  weights: { community: 0.3, editorial: 0.45, reputation: 0.1, briefFit: 0.1, availability: 0.05 },
  minEditorialScore: 7,
  requireTechnicalPass: true,
};

export function assertValidScoring(c: SelectionScoringConfig): void {
  const ws = Object.values(c.weights);
  invariant(ws.every((w) => w >= 0), 'scoring.negative_weight', 'weights must be ≥ 0');
  const sum = ws.reduce((a, b) => a + b, 0);
  invariant(Math.abs(sum - 1) < 1e-6, 'scoring.weights_sum', 'weights must sum to 1', { sum });
  invariant(
    c.minEditorialScore >= 0 && c.minEditorialScore <= 10,
    'scoring.gate_range',
    'editorial gate must be 0-10',
  );
}

export interface CandidateSignals {
  applicationId: string;
  narratorId: string;
  status: ApplicationStatus;
  technicalCheck: TechnicalCheck;
  communitySupport: number;
  /** average editorial evaluation 0-10, null if not evaluated yet */
  editorialScore: number | null;
  /** narrator reputation 0-100 */
  reputation: number;
  /** compatibility with the final creative brief 0-1 */
  briefFit: number;
  /** availability for the production schedule 0-1 */
  availability: number;
}

export interface ScoredCandidate extends CandidateSignals {
  communityRank: number;
  components: {
    community: number;
    editorial: number;
    reputation: number;
    briefFit: number;
    availability: number;
  };
  score: number; // 0-100
  eligible: boolean;
  ineligibleReasons: string[];
}

export function scoreCandidates(
  candidates: readonly CandidateSignals[],
  config: SelectionScoringConfig = DEFAULT_SCORING,
): ScoredCandidate[] {
  const maxSupport = Math.max(1, ...candidates.map((c) => c.communitySupport));
  const bySupport = [...candidates].sort((a, b) => b.communitySupport - a.communitySupport);

  const scored = candidates.map((c) => {
    const components = {
      community: c.communitySupport / maxSupport,
      editorial: (c.editorialScore ?? 0) / 10,
      reputation: Math.min(100, Math.max(0, c.reputation)) / 100,
      briefFit: Math.min(1, Math.max(0, c.briefFit)),
      availability: Math.min(1, Math.max(0, c.availability)),
    };
    const w = config.weights;
    const score =
      100 *
      (w.community * components.community +
        w.editorial * components.editorial +
        w.reputation * components.reputation +
        w.briefFit * components.briefFit +
        w.availability * components.availability);

    const reasons: string[] = [];
    if (config.requireTechnicalPass && c.technicalCheck !== TechnicalCheck.PASSED)
      reasons.push('technical_check_not_passed');
    if (c.editorialScore === null) reasons.push('not_evaluated');
    else if (c.editorialScore < config.minEditorialScore) reasons.push('below_editorial_gate');
    if (c.status !== ApplicationStatus.SHORTLISTED && c.status !== ApplicationStatus.UNDER_REVIEW)
      reasons.push('not_competing');

    return {
      ...c,
      communityRank: bySupport.findIndex((x) => x.applicationId === c.applicationId) + 1,
      components,
      score: Math.round(score * 100) / 100,
      eligible: reasons.length === 0,
      ineligibleReasons: reasons,
    };
  });

  return scored.sort(
    (a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      b.score - a.score ||
      a.applicationId.localeCompare(b.applicationId),
  );
}

export const recommend = (ranked: readonly ScoredCandidate[], slots: number): ScoredCandidate[] =>
  ranked.filter((c) => c.eligible).slice(0, slots);

export interface SelectionPick {
  applicationId: string;
  /** role in the production, e.g. "راوی اصلی" */
  role: string;
  /** public explanation of why this narrator was chosen */
  rationale: string;
}

/**
 * Validates a final selection. Invariants: 1..slots narrators, all distinct,
 * all shortlisted. Picking someone the scoring did not recommend is allowed
 * (editorial control) but requires an explicit override justification.
 */
export function assertValidSelection(input: {
  callStatus: NarratorCallStatus;
  slots: number;
  picks: readonly SelectionPick[];
  candidates: readonly ScoredCandidate[];
  overrideReason?: string | null;
}): { overrides: string[] } {
  invariant(
    input.callStatus === NarratorCallStatus.EVALUATING,
    'selection.call_not_evaluating',
    'selection can only be finalized while the call is in evaluation',
  );
  invariant(input.picks.length >= 1, 'selection.empty', 'select at least one narrator');
  invariant(
    input.picks.length <= input.slots,
    'selection.over_capacity',
    `cannot select more than ${input.slots} narrators`,
    { slots: input.slots, picked: input.picks.length },
  );
  const ids = input.picks.map((p) => p.applicationId);
  invariant(new Set(ids).size === ids.length, 'selection.duplicate', 'duplicate application');

  const narrators = new Set<string>();
  const overrides: string[] = [];
  const recommended = new Set(recommend(input.candidates, input.slots).map((c) => c.applicationId));

  for (const pick of input.picks) {
    const c = input.candidates.find((x) => x.applicationId === pick.applicationId);
    if (!c) throw new DomainError('NOT_FOUND', 'selection.unknown_application', 'unknown application');
    invariant(
      c.status === ApplicationStatus.SHORTLISTED,
      'selection.not_shortlisted',
      'only shortlisted applications can be selected',
      { applicationId: c.applicationId },
    );
    invariant(
      c.technicalCheck === TechnicalCheck.PASSED,
      'selection.technical_failed',
      'selected auditions must pass the technical check',
    );
    invariant(!narrators.has(c.narratorId), 'selection.same_narrator', 'narrator picked twice');
    narrators.add(c.narratorId);
    invariant(pick.role.trim().length > 0, 'selection.role_required', 'each pick needs a role');
    if (!recommended.has(c.applicationId)) overrides.push(c.applicationId);
  }

  if (overrides.length > 0) {
    invariant(
      input.overrideReason && input.overrideReason.trim().length >= 10,
      'selection.override_reason_required',
      'selecting non-recommended candidates requires an editorial justification',
      { overrides },
    );
  }
  return { overrides };
}

/** Brief fit: share of brief dimensions whose option the proposal matches. */
export function briefFit(
  brief: readonly { dimensionKey: string; optionKeys?: string[] }[],
  proposalOptions: Readonly<Record<string, string>>,
): { matched: number; total: number; ratio: number } {
  const considered = brief.filter((b) => b.optionKeys && b.optionKeys.length > 0);
  const matched = considered.filter((b) => b.optionKeys!.includes(proposalOptions[b.dimensionKey]))
    .length;
  const total = considered.length;
  return { matched, total, ratio: total === 0 ? 0 : matched / total };
}
