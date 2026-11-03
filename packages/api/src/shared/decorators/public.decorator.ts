import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** Route works without a session; if a valid session exists the user is still attached. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
