import { randomBytes } from 'node:crypto';

import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AuthCookies } from '../auth-cookies';
import { Public } from '../decorators/public.decorator';
import { TokenService } from '../token.service';
import { JwtAuthGuard } from './jwt-auth.guard';

import type { AppConfigService } from '../../config/app-config.service';
import type { Env } from '../../config/env.schema';
import type { AuthenticatedRequest } from '../auth-request';

const SECRET = randomBytes(32).toString('hex');
const values = new Map<keyof Env, unknown>([
  ['JWT_ACCESS_SECRET', SECRET],
  ['AUTH_COOKIE_PATH_PREFIX', '/api'],
  ['NODE_ENV', 'test'],
]);
const config = { get: (key: keyof Env) => values.get(key) } as unknown as AppConfigService;
const tokens = new TokenService(config);
const guard = new JwtAuthGuard(new Reflector(), tokens, new AuthCookies(config));

class PrivateController {
  handler(): void {
    // route body is irrelevant to the guard
  }
}

@Public()
class PublicController {
  handler(): void {
    // route body is irrelevant to the guard
  }
}

function contextFor(
  cookies: Record<string, string> | undefined,
  controller: new () => { handler: () => void } = PrivateController,
): { context: ExecutionContext; req: AuthenticatedRequest } {
  const fake: unknown = { cookies };
  const req = fake as AuthenticatedRequest;
  const handler: unknown = Reflect.get(controller.prototype, 'handler');
  const context = {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
}

describe('JwtAuthGuard', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('accepts a valid access-token cookie and attaches the principal', () => {
    const token = tokens.signAccessToken({ userId: 'u1', workspaceId: 'w1' });
    const { context, req } = contextFor({ access_token: token });

    expect(guard.canActivate(context)).toBe(true);
    expect(req.principal).toEqual({ userId: 'u1', workspaceId: 'w1' });
  });

  it('rejects a request without the cookie', () => {
    expect(() => guard.canActivate(contextFor({}).context)).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(contextFor(undefined).context)).toThrow(UnauthorizedException);
  });

  it('rejects a malformed token', () => {
    const { context } = contextFor({ access_token: 'not.a.jwt' });
    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('rejects an expired token', () => {
    jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
    const token = tokens.signAccessToken({ userId: 'u1', workspaceId: 'w1' });
    jest.setSystemTime(new Date('2026-01-01T00:16:00Z'));

    expect(() => guard.canActivate(contextFor({ access_token: token }).context)).toThrow(
      UnauthorizedException,
    );
  });

  it('lets @Public() routes through without a token', () => {
    const { context, req } = contextFor({}, PublicController);

    expect(guard.canActivate(context)).toBe(true);
    expect(req.principal).toBeUndefined();
  });
});
