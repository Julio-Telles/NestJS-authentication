import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Opens a route to callers without an access token. Every other route requires one. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
