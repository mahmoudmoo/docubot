import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AuthCookies } from '../auth-cookies';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { TokenService } from '../token.service';

import type { AuthenticatedRequest } from '../auth-request';

/**
 * Global guard: every route needs a valid access-token cookie unless marked `@Public()`.
 * The token is read from the `HttpOnly` cookie only (never a header or query string), so it
 * cannot leak through URLs, referrers or page scripts.
 *
 * @throws UnauthorizedException (401 `UNAUTHORIZED`) when the cookie is missing, malformed,
 * expired or forged. One generic error for all cases: the client only needs to know to refresh.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly cookies: AuthCookies,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.cookies.readAccessToken(req);
    const principal = token === undefined ? null : this.tokens.verifyAccessToken(token);
    if (!principal) {
      throw new UnauthorizedException('Authentication required');
    }
    req.principal = principal;
    return true;
  }
}
