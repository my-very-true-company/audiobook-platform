import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { Permission, hasPermission, isStaff } from '@nava/domain';
import { ANY_STAFF_KEY, PERMISSIONS_KEY } from 'src/shared/decorators/permissions.decorator';
import { AuthUser } from 'src/shared/types/auth-user';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const staffOnly = this.reflector.getAllAndOverride<boolean>(ANY_STAFF_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!required?.length && !staffOnly) return true;
    const user = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>().user;
    if (!user) throw new ForbiddenException('authentication required');
    if (staffOnly && !isStaff(user)) throw new ForbiddenException('staff only');
    const missing = (required ?? []).filter((p) => !hasPermission(user, p));
    if (missing.length) throw new ForbiddenException(`missing permission: ${missing.join(', ')}`);
    return true;
  }
}
