import { NarratorProfileStatus } from '@nava/domain';
import { appConfig } from 'src/core/config/app-config';
import { User } from 'src/services/users/entities/user.entity';

/** "علی احمدی" → "ع‌ا" (the avatar initials used across the product). */
export const initialsOf = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = [...parts[0]][0] ?? '';
  const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? '') : '';
  return last ? `${first}‌${last}` : first;
};

/** Stable public URL for an image asset (`GET /media/images/:id`). */
export const mediaImageUrl = (assetId: string | null | undefined): string | null =>
  assetId ? `${appConfig().publicApiUrl}/media/images/${assetId}` : null;

export interface PublicUser {
  id: string;
  displayName: string;
  initials: string;
  isNarrator: boolean;
  avatarUrl: string | null;
}

export const publicUser = (
  u: Pick<User, 'id' | 'displayName' | 'narratorStatus' | 'avatarAssetId'>,
): PublicUser => ({
  id: u.id,
  displayName: u.displayName,
  initials: initialsOf(u.displayName),
  isNarrator: u.narratorStatus === NarratorProfileStatus.ACTIVE,
  avatarUrl: mediaImageUrl(u.avatarAssetId),
});

/** Masks a phone number for display: 0912 345 6789 → 0912 *** 6789 */
export const maskPhone = (phone: string) =>
  phone.length >= 11 ? `${phone.slice(0, 4)} *** ${phone.slice(-4)}` : phone;
