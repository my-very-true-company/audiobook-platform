import { DomainError, invariant } from '../shared/errors';

/**
 * Ratings belong to an Edition (not to the Book, not directly to a narrator).
 * Narrator reputation aggregates the ratings of their editions, but each rating
 * keeps its edition context.
 */
export const RATING_CRITERIA = [
  'audio_quality',
  'faithfulness',
  'characters',
  'pronunciation',
  'brief_fit',
] as const;
export type RatingCriterion = (typeof RATING_CRITERIA)[number];

export interface RatingEligibilityPolicy {
  minListenedSeconds: number;
  orCompletedEpisodes: number;
}

export const DEFAULT_RATING_ELIGIBILITY: RatingEligibilityPolicy = {
  minListenedSeconds: 30 * 60,
  orCompletedEpisodes: 1,
};

export function assertCanRate(input: {
  userId: string;
  editionNarratorIds: readonly string[];
  listenedSeconds: number;
  completedEpisodes: number;
  policy?: RatingEligibilityPolicy;
}): void {
  const policy = input.policy ?? DEFAULT_RATING_ELIGIBILITY;
  if (input.editionNarratorIds.includes(input.userId)) {
    throw new DomainError('FORBIDDEN', 'rating.own_edition', 'narrators cannot rate their own edition');
  }
  invariant(
    input.listenedSeconds >= policy.minListenedSeconds ||
      input.completedEpisodes >= policy.orCompletedEpisodes,
    'rating.not_enough_listening',
    'listen to the edition a bit more before rating it',
    { listenedSeconds: input.listenedSeconds, required: policy.minListenedSeconds },
  );
}

const validScore = (s: number) => s >= 1 && s <= 5 && Number.isInteger(s * 2);

export function assertValidRating(input: {
  score: number;
  criteria?: Partial<Record<RatingCriterion, number>>;
  review?: string | null;
}): void {
  invariant(validScore(input.score), 'rating.score_invalid', 'score must be 1–5 in steps of 0.5');
  for (const [k, v] of Object.entries(input.criteria ?? {})) {
    invariant(
      (RATING_CRITERIA as readonly string[]).includes(k),
      'rating.unknown_criterion',
      `unknown criterion ${k}`,
    );
    invariant(validScore(v as number), 'rating.criterion_invalid', 'criterion must be 1–5');
  }
  invariant(
    !input.review || input.review.length <= 3000,
    'rating.review_too_long',
    'review is too long',
  );
}

export interface RatingAggregate {
  average: number; // one decimal
  count: number;
  /** percent per star bucket 5..1, integers summing to 100 when count > 0 */
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export function aggregateRatings(scores: readonly number[]): RatingAggregate {
  const count = scores.length;
  const buckets: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const s of scores) buckets[Math.min(5, Math.max(1, Math.round(s))) as 1 | 2 | 3 | 4 | 5]++;
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<1 | 2 | 3 | 4 | 5, number>;
  if (count > 0) {
    // largest remainder so the percentages sum to 100
    const keys = [5, 4, 3, 2, 1] as const;
    const raw = keys.map((k) => (buckets[k] * 100) / count);
    const floors = raw.map(Math.floor);
    let rem = 100 - floors.reduce((a, b) => a + b, 0);
    const order = raw.map((v, i) => ({ i, f: v - Math.floor(v) })).sort((a, b) => b.f - a.f || a.i - b.i);
    for (const { i } of order) {
      if (rem <= 0) break;
      floors[i]++;
      rem--;
    }
    keys.forEach((k, i) => (distribution[k] = floors[i]));
  }
  const average = count === 0 ? 0 : Math.round((scores.reduce((a, b) => a + b, 0) / count) * 10) / 10;
  return { average, count, distribution };
}

/** Bayesian average for ranking (small samples are pulled to the prior). */
export const bayesianAverage = (avg: number, count: number, prior = 4, weight = 20): number =>
  count === 0 ? prior : (avg * count + prior * weight) / (count + weight);
