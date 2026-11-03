import { SetMetadata } from '@nestjs/common';
import { Permission } from '@nava/domain';

export const PERMISSIONS_KEY = 'permissions';
/** Staff endpoint: the user needs ALL listed permissions. */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const ANY_STAFF_KEY = 'anyStaff';
/** Any staff role (admin panel shell). */
export const RequireStaff = () => SetMetadata(ANY_STAFF_KEY, true);
