import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC_KEY, RequestUser } from '../../common/decorators';
import { getJwtAccessSecret } from '../../common/env.validation';

export const ACCESS_COOKIE = 'pakkaxi_access';
export const REFRESH_COOKIE = 'pakkaxi_refresh';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(request);

    if (token) {
      try {
        const payload = await this.jwtService.verifyAsync<RequestUser>(token, {
          secret: getJwtAccessSecret(),
        });
        request.user = {
          id: payload.id,
          email: payload.email,
          username: payload.username,
          role: payload.role,
        };
      } catch {
        if (!isPublic) {
          throw new UnauthorizedException('Invalid or expired session token');
        }
      }
    }

    if (isPublic) return true;
    if (!request.user) {
      throw new UnauthorizedException('Authentication required');
    }
    return true;
  }

  private extractToken(req: Request): string | null {
    const cookieToken = req.cookies?.[ACCESS_COOKIE] as string | undefined;
    if (cookieToken) return cookieToken;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7);
    }
    return null;
  }
}
