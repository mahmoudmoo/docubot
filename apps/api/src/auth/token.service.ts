import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';

import { AppConfigService } from '../config/app-config.service';

/** Access tokens are short-lived: a stolen one is useful for at most 15 minutes. */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
/** Refresh tokens live 7 days and are rotated on every use. */
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Who the request acts for. `workspaceId` is the only source of tenant scoping (Standards §10). */
export interface AuthPrincipal {
  userId: string;
  workspaceId: string;
}

export interface IssuedRefreshToken {
  /** Raw value: goes to the cookie only, never to the database or logs. */
  token: string;
  /** SHA-256 hex digest stored in `RefreshToken.tokenHash`. */
  hash: string;
}

const ClaimsSchema = z.object({ sub: z.string().min(1), wid: z.string().min(1) });

/**
 * Issues and checks session tokens.
 *
 * Access token: JWT HS256 with claims `{ sub, wid }`; the algorithm is pinned on verification so a
 * token signed with `none` or an asymmetric key can never be accepted (algorithm confusion).
 * Refresh token: 32 random bytes, opaque — only its SHA-256 is persisted. A fast hash is fine
 * here (unlike passwords) because the input has 256 bits of entropy and cannot be brute-forced.
 */
@Injectable()
export class TokenService {
  private readonly jwt = new JwtService();

  constructor(private readonly config: AppConfigService) {}

  signAccessToken(principal: AuthPrincipal): string {
    return this.jwt.sign(
      { sub: principal.userId, wid: principal.workspaceId },
      {
        secret: this.config.get('JWT_ACCESS_SECRET'),
        algorithm: 'HS256',
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      },
    );
  }

  /**
   * Returns the principal of a valid, unexpired access token, or `null` for anything else
   * (expired, malformed, wrong signature, missing claims). Tokens signed with
   * `JWT_ACCESS_SECRET_PREVIOUS` are still accepted so a secret rotation logs nobody out.
   */
  verifyAccessToken(token: string): AuthPrincipal | null {
    const secrets = [
      this.config.get('JWT_ACCESS_SECRET'),
      this.config.get('JWT_ACCESS_SECRET_PREVIOUS'),
    ].filter((secret): secret is string => secret !== undefined);

    for (const secret of secrets) {
      try {
        const claims = ClaimsSchema.safeParse(
          this.jwt.verify<object>(token, { secret, algorithms: ['HS256'] }),
        );
        return claims.success ? { userId: claims.data.sub, workspaceId: claims.data.wid } : null;
      } catch {
        // Wrong secret, expired or malformed: try the next secret, then give up.
      }
    }
    return null;
  }

  generateRefreshToken(): IssuedRefreshToken {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hashRefreshToken(token) };
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Constant-time comparison of two hex digests. The database lookup already matched by hash;
   * this re-check guards against a lookup that is not exact (collation, future refactors)
   * without leaking how many leading characters matched.
   */
  hashesEqual(a: string, b: string): boolean {
    const left = Buffer.from(a, 'hex');
    const right = Buffer.from(b, 'hex');
    return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
  }
}
