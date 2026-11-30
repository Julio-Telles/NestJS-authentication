import type { Request } from 'express';
import type { Role } from '../users/role.enum';

/** The caller, as read from a verified access token. */
export interface AuthUser {
  id: string;
  role: Role;
}

export type AuthenticatedRequest = Request & { user: AuthUser };
