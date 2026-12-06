import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import type { AuthenticatedRequest } from '../../auth/auth-request';

/**
 * Rate limit per signed-in user instead of per IP, for authenticated routes such as the
 * Playground chat (each answer costs AI tokens). Runs after the global `JwtAuthGuard`, so the
 * principal is set; the IP is only a fallback for a route that is misconfigured as public.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const { principal, ip } = req as unknown as AuthenticatedRequest;
    return Promise.resolve(principal ? `user:${principal.userId}` : `ip:${ip ?? 'unknown'}`);
  }
}
