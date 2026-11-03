import { bayesianAverage } from '../engagement/rating';

/**
 * Narrator reputation is derived from meaningful, verifiable activity.
 * Followers are deliberately NOT a signal, and self-support is excluded at the
 * source (self-voting is forbidden by the proposal/application rules).
 */
export interface ReputationSignals {
  completedEditions: number;
  publishedEpisodes: number;
  ratingAverage: number; // 0-5 across all edition ratings of the narrator
  ratingCount: number;
  satisfiedRatings: number; // ratings ≥ 4
  deliveryReliability: number; // 0-1 on-time submissions
  applications: number;
  selections: number;
  editorialAverage: number | null; // 0-10 platform evaluations
  communitySupportReceived: number; // supports from other users on auditions/proposals
}

export interface ReputationWeights {
  experience: number;
  rating: number;
  reliability: number;
  editorial: number;
  community: number;
}

export const DEFAULT_REPUTATION_WEIGHTS: ReputationWeights = {
  experience: 0.2,
  rating: 0.35,
  reliability: 0.15,
  editorial: 0.2,
  community: 0.1,
};

export interface ReputationResult {
  score: number; // 0-100
  components: Record<keyof ReputationWeights, number>; // each 0-1
  satisfactionPercent: number; // "رضایت جامعه"
  selection: { selected: number; applied: number };
}

const saturate = (value: number, half: number) => value / (value + half); // 0..1, =0.5 at `half`

export function computeReputation(
  s: ReputationSignals,
  w: ReputationWeights = DEFAULT_REPUTATION_WEIGHTS,
): ReputationResult {
  const components = {
    experience: 0.6 * saturate(s.completedEditions, 3) + 0.4 * saturate(s.publishedEpisodes, 40),
    rating: s.ratingCount === 0 ? 0.5 : (bayesianAverage(s.ratingAverage, s.ratingCount) - 1) / 4,
    reliability: Math.max(0, Math.min(1, s.deliveryReliability)),
    editorial: s.editorialAverage === null ? 0.5 : s.editorialAverage / 10,
    community: saturate(Math.log1p(s.communitySupportReceived), Math.log1p(200)),
  };
  const score =
    100 *
    (w.experience * components.experience +
      w.rating * components.rating +
      w.reliability * components.reliability +
      w.editorial * components.editorial +
      w.community * components.community);
  return {
    score: Math.round(score * 10) / 10,
    components,
    satisfactionPercent: s.ratingCount === 0 ? 0 : Math.round((s.satisfiedRatings / s.ratingCount) * 100),
    selection: { selected: s.selections, applied: s.applications },
  };
}
