import { StateMachine } from '../shared/state-machine';
import { DomainError, invariant } from '../shared/errors';
import { allocate } from '../shared/money';

/**
 * Creative direction is the community's structured preference for how the next
 * edition should be performed. Votes are a signal, not a production spec: the
 * editorial team publishes the final creative brief, which may deviate.
 */
export enum DirectionStatus {
  COLLECTING = 'collecting', // preferences collected alongside demand
  ACTIVE = 'active', // formal direction phase with a deadline
  FINALIZED = 'finalized', // final brief published by the editorial team
  CANCELLED = 'cancelled',
}

export const directionMachine = new StateMachine<DirectionStatus>('creative_direction', {
  [DirectionStatus.COLLECTING]: [DirectionStatus.ACTIVE, DirectionStatus.CANCELLED],
  [DirectionStatus.ACTIVE]: [DirectionStatus.FINALIZED, DirectionStatus.CANCELLED],
  [DirectionStatus.FINALIZED]: [],
  [DirectionStatus.CANCELLED]: [],
});

export interface DimensionOption {
  key: string;
  label: string;
}

export interface DirectionDimension {
  key: string;
  label: string;
  options: readonly DimensionOption[];
}

/** Default dimension template; each direction gets its own copy and can be customized. */
export const DEFAULT_DIMENSIONS: readonly DirectionDimension[] = [
  {
    key: 'voice',
    label: 'صدای گوینده',
    options: [
      { key: 'male', label: 'مرد' },
      { key: 'female', label: 'زن' },
      { key: 'any', label: 'فرقی ندارد' },
    ],
  },
  {
    key: 'performance',
    label: 'نوع اجرا',
    options: [
      { key: 'dramatic', label: 'نمایشی' },
      { key: 'literary', label: 'آرام و ادبی' },
      { key: 'emotional', label: 'احساسی' },
      { key: 'neutral', label: 'خنثی' },
    ],
  },
  {
    key: 'pacing',
    label: 'سرعت روایت',
    options: [
      { key: 'slow', label: 'آهسته' },
      { key: 'normal', label: 'معمولی' },
      { key: 'fast', label: 'سریع' },
    ],
  },
  {
    key: 'narrator_count',
    label: 'تعداد گوینده',
    options: [
      { key: 'single', label: 'یک گوینده' },
      { key: 'multiple', label: 'چند گوینده' },
    ],
  },
  {
    key: 'atmosphere',
    label: 'فضاسازی',
    options: [
      { key: 'dark', label: 'تاریک' },
      { key: 'minimal', label: 'مینیمال' },
      { key: 'cinematic', label: 'سینمایی' },
      { key: 'natural', label: 'طبیعی' },
    ],
  },
  {
    key: 'music',
    label: 'موسیقی و طراحی صوتی',
    options: [
      { key: 'limited', label: 'محدود' },
      { key: 'none', label: 'بدون موسیقی' },
      { key: 'cinematic', label: 'سینمایی' },
    ],
  },
];

export interface DirectionFacts {
  status: DirectionStatus;
  closesAt: Date | null;
  dimensions: readonly DirectionDimension[];
}

export const isVotingOpen = (d: DirectionFacts, now: Date = new Date()): boolean =>
  (d.status === DirectionStatus.COLLECTING || d.status === DirectionStatus.ACTIVE) &&
  (!d.closesAt || d.closesAt > now);

export function assertCanVote(
  d: DirectionFacts,
  dimensionKey: string,
  optionKey: string,
  now: Date = new Date(),
): void {
  if (!isVotingOpen(d, now)) {
    throw new DomainError('INVARIANT', 'direction.voting_closed', 'voting on this direction is closed');
  }
  const dim = d.dimensions.find((x) => x.key === dimensionKey);
  invariant(dim, 'direction.unknown_dimension', `unknown dimension "${dimensionKey}"`);
  invariant(
    dim!.options.some((o) => o.key === optionKey),
    'direction.unknown_option',
    `unknown option "${optionKey}" for "${dimensionKey}"`,
  );
}

export interface VoteCount {
  dimensionKey: string;
  optionKey: string;
  count: number;
}

export interface OptionResult {
  key: string;
  label: string;
  votes: number;
  percent: number; // integer, all options of a dimension sum to 100 (when voters > 0)
}

export interface DimensionResult {
  key: string;
  label: string;
  voters: number;
  options: OptionResult[]; // sorted by votes desc
  leader: OptionResult | null;
  /** top two options are within the close-race margin: both may be accepted in casting */
  closeRace: boolean;
}

export interface AggregationConfig {
  closeRaceMarginPercent: number;
}

export const DEFAULT_AGGREGATION: AggregationConfig = { closeRaceMarginPercent: 15 };

export function aggregateVotes(
  dimensions: readonly DirectionDimension[],
  counts: readonly VoteCount[],
  config: AggregationConfig = DEFAULT_AGGREGATION,
): DimensionResult[] {
  return dimensions.map((dim) => {
    const votes = dim.options.map(
      (o) =>
        counts.find((c) => c.dimensionKey === dim.key && c.optionKey === o.key)?.count ?? 0,
    );
    const voters = votes.reduce((a, b) => a + b, 0);
    const percents = voters > 0 ? allocate(100, votes) : votes.map(() => 0);
    const options = dim.options
      .map((o, i) => ({ key: o.key, label: o.label, votes: votes[i], percent: percents[i] }))
      .sort((a, b) => b.votes - a.votes);
    const leader = voters > 0 ? options[0] : null;
    const closeRace =
      voters > 0 &&
      options.length > 1 &&
      options[1].votes > 0 &&
      options[0].percent - options[1].percent <= config.closeRaceMarginPercent;
    return { key: dim.key, label: dim.label, voters, options, leader, closeRace };
  });
}

/** "4 of 6 questions" — how complete a user's participation is. */
export const participation = (dimensionCount: number, answered: number) => ({
  answered,
  total: dimensionCount,
  percent: dimensionCount === 0 ? 0 : Math.round((answered / dimensionCount) * 100),
  complete: answered >= dimensionCount,
});

/** The live, computed draft — what casting would use if voting ended now. */
export interface CommunityBriefItem {
  dimensionKey: string;
  label: string;
  value: string;
  optionKeys: string[];
  closeRace: boolean;
}

export function communityBrief(results: readonly DimensionResult[]): CommunityBriefItem[] {
  return results
    .filter((r) => r.leader)
    .map((r) => {
      const keys = r.closeRace ? [r.options[0].key, r.options[1].key] : [r.options[0].key];
      const labels = r.closeRace ? [r.options[0].label, r.options[1].label] : [r.options[0].label];
      return {
        dimensionKey: r.key,
        label: r.label,
        value: labels.join(' / '),
        optionKeys: keys,
        closeRace: r.closeRace,
      };
    });
}

/** The editorial, final brief. Structured items + free text, never just text. */
export interface FinalBriefItem {
  dimensionKey: string;
  label: string;
  value: string;
  optionKeys?: string[];
}

export interface FinalBrief {
  summary: string;
  items: FinalBriefItem[];
  selectedProposalId: string | null;
}

export function assertValidFinalBrief(brief: FinalBrief, dims: readonly DirectionDimension[]): void {
  invariant(brief.summary.trim().length > 0, 'brief.summary_required', 'brief summary is required');
  invariant(brief.items.length > 0, 'brief.items_required', 'brief needs at least one dimension');
  for (const item of brief.items) {
    invariant(
      dims.some((d) => d.key === item.dimensionKey),
      'brief.unknown_dimension',
      `unknown dimension "${item.dimensionKey}" in brief`,
    );
    invariant(item.value.trim().length > 0, 'brief.empty_item', 'brief items need a value');
  }
}
