import { DomainError } from '../shared/errors';
import { Actor, Permission, hasPermission, isActive, isActiveNarrator } from '../identity/roles';

/**
 * Domain-aware authorization. Role permissions answer "may this kind of user
 * do X at all"; participation checks (ownership, assignment) answer "on THIS
 * resource". Both are enforced in the application layer for every request —
 * never only in the UI.
 */
export function requirePermission(actor: Actor, permission: Permission): void {
  if (!hasPermission(actor, permission)) {
    throw new DomainError('FORBIDDEN', 'auth.permission_missing', `missing permission ${permission}`, {
      permission,
    });
  }
}

export function requireActive(actor: Actor): void {
  if (!isActive(actor)) {
    throw new DomainError('FORBIDDEN', 'auth.account_inactive', 'your account is not active');
  }
}

export function requireNarrator(actor: Actor): void {
  if (!isActiveNarrator(actor)) {
    throw new DomainError(
      'FORBIDDEN',
      'auth.narrator_required',
      'activate and verify your narrator profile first',
    );
  }
}

/** Users can never modify another user's resources through ordinary APIs. */
export function requireOwner(actor: Actor, ownerId: string, what = 'resource'): void {
  if (actor.id !== ownerId) {
    throw new DomainError('FORBIDDEN', 'auth.not_owner', `you do not own this ${what}`);
  }
}

/** Owner OR a staff member holding the given permission. */
export function requireOwnerOr(actor: Actor, ownerId: string, permission: Permission): void {
  if (actor.id === ownerId) return;
  requirePermission(actor, permission);
}

/** Members of an edition's production: its narrators plus reviewing/editorial staff. */
export function isProductionMember(actor: Actor, editionNarratorIds: readonly string[]): boolean {
  return (
    editionNarratorIds.includes(actor.id) ||
    hasPermission(actor, Permission.EPISODE_REVIEW) ||
    hasPermission(actor, Permission.EDITION_MANAGE)
  );
}
