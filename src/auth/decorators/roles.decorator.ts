import { SetMetadata } from '@nestjs/common';
import type { Role } from '../../users/role.enum';

export const ROLES_KEY = 'roles';

/** Restricts a route to the given roles. Checked after the access token. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
