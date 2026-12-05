import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';

import type { AuthenticatedRequest } from '../auth-request';
import type { AuthPrincipal } from '../token.service';

/**
 * Resolves `{ userId, workspaceId }` from the verified access token. Tenant scoping must use this
 * value and never an id from the body, query or path (Standards §10).
 *
 * @throws UnauthorizedException when used on a route that skipped `JwtAuthGuard` (`@Public()`),
 * so a misconfigured route fails closed instead of running without a tenant.
 */
export function principalFromContext(_data: unknown, context: ExecutionContext): AuthPrincipal {
  const principal = context.switchToHttp().getRequest<AuthenticatedRequest>().principal;
  if (!principal) {
    throw new UnauthorizedException();
  }
  return principal;
}

export const CurrentUser = createParamDecorator(principalFromContext);
