import { SESSION_HINT_COOKIE } from '@docubot/shared';

import { AuthCookies, readCookie } from './auth-cookies';

import type { AppConfigService } from '../config/app-config.service';
import type { Env } from '../config/env.schema';
import type { Request, Response } from 'express';

function makeCookies(nodeEnv: Env['NODE_ENV'], prefix = '/api'): AuthCookies {
  const values = new Map<string, unknown>([
    ['NODE_ENV', nodeEnv],
    ['AUTH_COOKIE_PATH_PREFIX', prefix],
  ]);
  return new AuthCookies({ get: (key: string) => values.get(key) } as unknown as AppConfigService);
}

function fakeResponse() {
  const res = { cookie: jest.fn(), clearCookie: jest.fn() };
  return { res, typed: res as unknown as Response };
}

describe('AuthCookies', () => {
  it('sets HttpOnly SameSite cookies, Secure in production, refresh scoped to the auth path', () => {
    const { res, typed } = fakeResponse();

    makeCookies('production').set(typed, { accessToken: 'jwt', refreshToken: 'opaque' });

    expect(res.cookie).toHaveBeenCalledWith('access_token', 'jwt', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 15 * 60 * 1000,
    });
    expect(res.cookie).toHaveBeenCalledWith('refresh_token', 'opaque', {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/api/auth',
      maxAge: 7 * 24 * 3600 * 1000,
    });
    expect(res.cookie).toHaveBeenCalledWith(
      SESSION_HINT_COOKIE,
      '1',
      expect.objectContaining({ httpOnly: true, path: '/', sameSite: 'lax' }),
    );
  });

  it('omits Secure outside production so http://localhost works', () => {
    const { res, typed } = fakeResponse();

    makeCookies('development', '').set(typed, { accessToken: 'a', refreshToken: 'r' });

    expect(res.cookie).toHaveBeenCalledWith(
      'refresh_token',
      'r',
      expect.objectContaining({ secure: false, path: '/auth' }),
    );
  });

  it('clears all three cookies with matching paths', () => {
    const { res, typed } = fakeResponse();

    makeCookies('production').clear(typed);

    expect(res.clearCookie).toHaveBeenCalledWith(
      'access_token',
      expect.objectContaining({ path: '/' }),
    );
    expect(res.clearCookie).toHaveBeenCalledWith(
      'refresh_token',
      expect.objectContaining({ path: '/api/auth', secure: true }),
    );
    expect(res.clearCookie).toHaveBeenCalledWith(
      SESSION_HINT_COOKIE,
      expect.objectContaining({ path: '/' }),
    );
  });

  it('reads the tokens from parsed cookies', () => {
    const cookies = makeCookies('test');
    const req = { cookies: { access_token: 'a', refresh_token: 'r' } } as unknown as Request;

    expect(cookies.readAccessToken(req)).toBe('a');
    expect(cookies.readRefreshToken(req)).toBe('r');
  });
});

describe('readCookie', () => {
  it.each([
    ['no cookie object', undefined],
    ['a missing cookie', {}],
    ['an empty value', { x: '' }],
    ['a non-string value', { x: { nested: true } }],
  ])('returns undefined for %s', (_case, cookies) => {
    expect(readCookie({ cookies } as unknown as Request, 'x')).toBeUndefined();
  });
});
