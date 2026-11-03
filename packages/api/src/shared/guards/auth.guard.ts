import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Request } from 'express';
import { Repository } from 'typeorm';
import { UserStatus } from '@nava/domain';
import { IS_PUBLIC_KEY } from 'src/shared/decorators/public.decorator';
import { User } from 'src/services/users/entities/user.entity';
import { AuthUser } from 'src/shared/types/auth-user';
import { appConfig } from 'src/core/config/app-config';

export interface AccessTokenPayload {
  sub: string;
}

export const extractAccessToken = (req: Request): string | null => {
  const cookie = (req.cookies as Record<string, string> | undefined)?.accessToken;
  if (cookie) return cookie;
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : null;
};

/**
 * Global authentication guard. Loads the user from the database on every
 * request so suspensions and role changes take effect immediately.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = extractAccessToken(req);

    if (token) {
      try {
        const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
          secret: appConfig().jwt.secret,
        });
        const user = await this.users.findOne({ where: { id: payload.sub } });
        if (user && user.status === UserStatus.ACTIVE) {
          req.user = {
            id: user.id,
            phone: user.phone,
            displayName: user.displayName,
            roles: user.roles,
            status: user.status,
            narratorStatus: user.narratorStatus,
          };
        }
      } catch {
        // invalid/expired token: treated as anonymous on public routes
      }
    }
    if (!req.user && !isPublic) throw new UnauthorizedException('authentication required');
    return true;
  }
}
