import { Injectable } from '@nestjs/common';

import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, SESSION_HINT_COOKIE } from '@docubot/shared';

import { AppConfigService } from '../config/app-config.service';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from './token.service';

import type { CookieOptions, Request, Response } from 'express';

export interface SessionCookies {
  accessToken: string;
  refreshToken: string;
}

/**
 * Writes and clears the session cookies.
 *
 * - `HttpOnly`: page scripts (and so XSS) can never read a token.
 * - `Secure` in production: tokens never travel over plain HTTP.
 * - `SameSite=Lax` (access) / `Strict` (refresh): other sites cannot make the browser send them on
 *   cross-site POSTs (CSRF); the refresh token is only ever sent by our own same-origin fetch.
 * - The refresh cookie is scoped to `<prefix>/auth`, so it never rides along on ordinary API
 *   calls where a logging or proxy bug could expose it.
 */
@Injectable()
export class AuthCookies {
  constructor(private readonly config: AppConfigService) {}

  set(res: Response, cookies: SessionCookies): void {
    res.cookie(ACCESS_TOKEN_COOKIE, cookies.accessToken, {
      ...this.base('/'),
      sameSite: 'lax',
      maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
    });
    res.cookie(REFRESH_TOKEN_COOKIE, cookies.refreshToken, {
      ...this.base(this.refreshPath()),
      sameSite: 'strict',
      maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
    });
    res.cookie(SESSION_HINT_COOKIE, '1', {
      ...this.base('/'),
      sameSite: 'lax',
      maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
    });
  }

  clear(res: Response): void {
    res.clearCookie(ACCESS_TOKEN_COOKIE, { ...this.base('/'), sameSite: 'lax' });
    res.clearCookie(REFRESH_TOKEN_COOKIE, { ...this.base(this.refreshPath()), sameSite: 'strict' });
    res.clearCookie(SESSION_HINT_COOKIE, { ...this.base('/'), sameSite: 'lax' });
  }

  readAccessToken(req: Request): string | undefined {
    return readCookie(req, ACCESS_TOKEN_COOKIE);
  }

  readRefreshToken(req: Request): string | undefined {
    return readCookie(req, REFRESH_TOKEN_COOKIE);
  }

  /** Browser-visible path of the auth routes (the web app proxies `/api/*` to this API). */
  refreshPath(): string {
    return `${this.config.get('AUTH_COOKIE_PATH_PREFIX')}/auth`;
  }

  private base(path: string): CookieOptions {
    return { httpOnly: true, secure: this.config.get('NODE_ENV') === 'production', path };
  }
}

/** Reads a cookie parsed by `cookie-parser`; anything but a non-empty string counts as absent. */
export function readCookie(req: Request, name: string): string | undefined {
  const cookies: unknown = req.cookies;
  if (typeof cookies !== 'object' || cookies === null) {
    return undefined;
  }
  const value: unknown = Reflect.get(cookies, name);
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
