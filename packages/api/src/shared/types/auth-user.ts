import { Actor } from '@nava/domain';

/** The authenticated principal attached to each request (always fresh from the DB). */
export interface AuthUser extends Actor {
  phone: string;
  displayName: string;
}
