import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../../users/role.enum';
import type { AuthUser } from '../auth-user';
import { RolesGuard } from './roles.guard';

function contextFor(user: AuthUser | undefined): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const reflector = new Reflector();
  const guard = new RolesGuard(reflector);
  const roles = (value: Role[] | undefined) =>
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(value);

  it('lets any authenticated caller through when the route names no role', () => {
    roles(undefined);
    expect(guard.canActivate(contextFor({ id: 'u1', role: Role.User }))).toBe(
      true,
    );
  });

  it('accepts a caller with one of the required roles', () => {
    roles([Role.Admin]);
    expect(guard.canActivate(contextFor({ id: 'u1', role: Role.Admin }))).toBe(
      true,
    );
  });

  it('refuses everyone else with 403', () => {
    roles([Role.Admin]);
    expect(() =>
      guard.canActivate(contextFor({ id: 'u1', role: Role.User })),
    ).toThrow(ForbiddenException);
    expect(() => guard.canActivate(contextFor(undefined))).toThrow(
      ForbiddenException,
    );
  });
});
