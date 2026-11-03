import {
  Award,
  Ban,
  Check,
  CircleCheck,
  Eye,
  HandHeart,
  Hourglass,
  Megaphone,
  MicVocal,
  ShieldCheck,
  Users,
  Vote,
  type LucideIcon,
} from 'lucide-react';
import { BookJourneyStage, RightsStatus } from '@nava/domain';
import { cn } from '@/utils/format';

export type BadgeStatus =
  | 'requested'
  | 'demand'
  | 'direction'
  | 'applications'
  | 'selection'
  | 'selected'
  | 'production'
  | 'review'
  | 'published'
  | 'completed'
  | 'unavailable';

const BADGES: Record<BadgeStatus, { label: string; icon: LucideIcon; cls: string }> = {
  requested: { label: 'درخواست‌شده', icon: HandHeart, cls: 'bg-demand-soft text-demand' },
  demand: { label: 'در حال جمع‌آوری تقاضا', icon: Users, cls: 'bg-demand-soft text-demand' },
  direction: { label: 'تعیین شیوهٔ اجرا', icon: Vote, cls: 'bg-direction-soft text-direction' },
  applications: {
    label: 'فراخوان گوینده باز است',
    icon: Megaphone,
    cls: 'bg-accent-soft text-accent',
  },
  selection: { label: 'در حال انتخاب', icon: Hourglass, cls: 'bg-selection-soft text-selection' },
  selected: { label: 'گوینده انتخاب شد', icon: Award, cls: 'bg-selected-soft text-selected' },
  production: { label: 'در حال تولید', icon: MicVocal, cls: 'bg-production-soft text-production' },
  review: { label: 'در حال بازبینی', icon: Eye, cls: 'bg-selection-soft text-selection' },
  published: { label: 'منتشر شده', icon: CircleCheck, cls: 'bg-published-soft text-published' },
  completed: { label: 'تکمیل‌شده', icon: Check, cls: 'bg-ink text-inverse' },
  unavailable: {
    label: 'امکان تولید ندارد',
    icon: Ban,
    cls: 'bg-unavailable-soft text-unavailable',
  },
};

/** The journey stage (computed by the domain) → its visual badge. */
const STAGE_BADGE: Record<BookJourneyStage, BadgeStatus> = {
  [BookJourneyStage.NOT_REQUESTED]: 'requested',
  [BookJourneyStage.REQUESTED]: 'requested',
  [BookJourneyStage.GATHERING_DEMAND]: 'demand',
  [BookJourneyStage.DIRECTION_ACTIVE]: 'direction',
  [BookJourneyStage.CASTING_OPEN]: 'applications',
  [BookJourneyStage.SELECTING]: 'selection',
  [BookJourneyStage.NARRATORS_SELECTED]: 'selected',
  [BookJourneyStage.IN_PRODUCTION]: 'production',
  [BookJourneyStage.UNDER_REVIEW]: 'review',
  [BookJourneyStage.PUBLISHED]: 'published',
  [BookJourneyStage.COMPLETED]: 'completed',
  [BookJourneyStage.UNAVAILABLE]: 'unavailable',
};

export const stageBadge = (stage: BookJourneyStage): BadgeStatus => STAGE_BADGE[stage];

export function Badge({
  status,
  label,
  className,
  size = 'M',
}: {
  status: BadgeStatus;
  label?: string;
  className?: string;
  size?: 'S' | 'M';
}) {
  const b = BADGES[status];
  const Icon = b.icon;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full t-caption-strong whitespace-nowrap',
        size === 'M' ? 'px-2.5 py-1' : 'px-2 py-0.5',
        b.cls,
        className,
      )}
    >
      <Icon size={14} strokeWidth={2} />
      {label ?? b.label}
    </span>
  );
}

export function StageBadge({
  stage,
  label,
  className,
}: {
  stage: BookJourneyStage;
  label?: string;
  className?: string;
}) {
  return <Badge status={stageBadge(stage)} label={label} className={className} />;
}

export function RightsBadge({ status, className }: { status: RightsStatus; className?: string }) {
  const ok = status === RightsStatus.LICENSED || status === RightsStatus.PUBLIC_DOMAIN;
  const blocked = status === RightsStatus.UNAVAILABLE || status === RightsStatus.RESTRICTED;
  const Icon = ok ? ShieldCheck : blocked ? Ban : Hourglass;
  const label = ok
    ? 'حقوق انتشار تأیید شده'
    : blocked
      ? 'حقوق انتشار در دسترس نیست'
      : 'بررسی حقوق انتشار در جریان است';
  const color = ok ? 'text-selected' : blocked ? 'text-unavailable' : 'text-selection';
  return (
    <span className={cn('inline-flex items-center gap-1.5 t-caption-strong', color, className)}>
      <Icon size={16} strokeWidth={2} />
      {label}
    </span>
  );
}
