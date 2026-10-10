/**
 * One unified User. Everybody is a listener; additional capabilities come from
 * staff roles (granted by admins) and from the narrator profile (activated by
 * the user and verified by the platform). Project-level rights (e.g. "this
 * narrator may upload episodes of this edition") are NOT roles — they are
 * derived from participation and checked by the authorization policies.
 */
export enum UserRole {
  LISTENER = 'listener',
  REVIEWER = 'reviewer', // audio quality reviewer (ناظر کیفی)
  EDITOR = 'editor', // editorial team: direction, casting, publication
  RIGHTS_MANAGER = 'rights_manager',
  FINANCE = 'finance',
  MODERATOR = 'moderator',
  ADMIN = 'admin',
}

export enum UserStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  BANNED = 'banned',
}

export enum NarratorProfileStatus {
  INACTIVE = 'inactive', // listener only
  PENDING_VERIFICATION = 'pending_verification', // all steps submitted, waiting for platform
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
}

export enum Permission {
  // catalog & rights
  BOOK_MANAGE = 'book.manage',
  RIGHTS_MANAGE = 'rights.manage',
  // demand & direction
  REQUEST_MANAGE = 'request.manage',
  DIRECTION_MANAGE = 'direction.manage',
  // editions & casting
  EDITION_MANAGE = 'edition.manage',
  CASTING_EVALUATE = 'casting.evaluate',
  CASTING_FINALIZE = 'casting.finalize',
  // production
  EPISODE_REVIEW = 'episode.review',
  EPISODE_PUBLISH = 'episode.publish',
  // commerce & finance
  PRICING_MANAGE = 'pricing.manage',
  FINANCE_READ = 'finance.read',
  FINANCE_OPERATE = 'finance.operate', // refunds, payouts, manual reconciliation
  ENTITLEMENT_GRANT = 'entitlement.grant',
  // community
  MODERATE = 'moderation.act',
  NARRATOR_VERIFY = 'narrator.verify',
  // platform
  USER_MANAGE = 'user.manage',
  AUDIT_READ = 'audit.read',
}

const ALL_PERMISSIONS = Object.values(Permission);

export const ROLE_PERMISSIONS: Readonly<Record<UserRole, readonly Permission[]>> = {
  [UserRole.LISTENER]: [],
  [UserRole.REVIEWER]: [Permission.EPISODE_REVIEW, Permission.CASTING_EVALUATE],
  [UserRole.EDITOR]: [
    Permission.BOOK_MANAGE,
    Permission.REQUEST_MANAGE,
    Permission.DIRECTION_MANAGE,
    Permission.EDITION_MANAGE,
    Permission.CASTING_EVALUATE,
    Permission.CASTING_FINALIZE,
    Permission.EPISODE_REVIEW,
    Permission.EPISODE_PUBLISH,
    Permission.NARRATOR_VERIFY,
  ],
  [UserRole.RIGHTS_MANAGER]: [Permission.BOOK_MANAGE, Permission.RIGHTS_MANAGE],
  [UserRole.FINANCE]: [
    Permission.FINANCE_READ,
    Permission.FINANCE_OPERATE,
    Permission.PRICING_MANAGE,
    Permission.ENTITLEMENT_GRANT,
  ],
  [UserRole.MODERATOR]: [Permission.MODERATE],
  [UserRole.ADMIN]: ALL_PERMISSIONS,
};

/** The minimal view of a user that authorization decisions need. */
export interface Actor {
  id: string;
  roles: readonly UserRole[];
  status: UserStatus;
  narratorStatus: NarratorProfileStatus;
}

export const permissionsOf = (roles: readonly UserRole[]): Set<Permission> => {
  const set = new Set<Permission>();
  for (const role of roles) for (const p of ROLE_PERMISSIONS[role] ?? []) set.add(p);
  return set;
};

export const hasPermission = (actor: Actor, permission: Permission): boolean =>
  actor.status === UserStatus.ACTIVE && permissionsOf(actor.roles).has(permission);

export const isActive = (actor: Actor): boolean => actor.status === UserStatus.ACTIVE;

export const isActiveNarrator = (actor: Actor): boolean =>
  isActive(actor) && actor.narratorStatus === NarratorProfileStatus.ACTIVE;

export const isStaff = (actor: Actor): boolean =>
  actor.roles.some((r) => r !== UserRole.LISTENER);
