import type { AuthPrincipal } from './token.service';
import type { Request } from 'express';

/** A request after `JwtAuthGuard` accepted it. */
export interface AuthenticatedRequest extends Request {
  principal?: AuthPrincipal;
}
