import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';

import { AuthController } from './auth.controller';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import { LoginDto } from './dto/login.dto';
import { SignupDto } from './dto/signup.dto';

import type { AuthCookies } from './auth-cookies';
import type { AuthResult, AuthService } from './auth.service';
import type { Request, Response } from 'express';

const result: AuthResult = {
  session: {
    user: { id: 'u1', email: 'a@b.example', name: 'A' },
    workspace: { id: 'w1', name: null, onboardingStep: 1, onboardingCompletedAt: null },
  },
  cookies: { accessToken: 'jwt', refreshToken: 'opaque' },
};

function setup() {
  const auth = {
    signup: jest.fn().mockResolvedValue(result),
    login: jest.fn().mockResolvedValue(result),
    refresh: jest.fn().mockResolvedValue(result),
    logout: jest.fn().mockResolvedValue(undefined),
    me: jest.fn().mockResolvedValue(result.session),
  };
  const cookies = {
    set: jest.fn(),
    clear: jest.fn(),
    readRefreshToken: jest.fn().mockReturnValue('opaque-in'),
  };
  const controller = new AuthController(
    auth as unknown as AuthService,
    cookies as unknown as AuthCookies,
  );
  const fakeReq: unknown = {
    ip: '203.0.113.9',
    get: (name: string) => (name === 'user-agent' ? 'jest-agent' : undefined),
  };
  const fakeRes: unknown = {};
  const req = fakeReq as Request;
  const res = fakeRes as Response;
  return { controller, auth, cookies, req, res };
}

const meta = { userAgent: 'jest-agent', ip: '203.0.113.9' };

describe('AuthController', () => {
  it('signup: passes the validated body and client meta, sets cookies, returns the session', async () => {
    const { controller, auth, cookies, req, res } = setup();
    const body = Object.assign(new SignupDto(), {
      name: 'A',
      email: 'a@b.example',
      password: 'longenough',
    });

    await expect(controller.signup(body, req, res)).resolves.toEqual(result.session);
    expect(auth.signup).toHaveBeenCalledWith(body, meta);
    expect(cookies.set).toHaveBeenCalledWith(res, result.cookies);
  });

  it('login: same flow as signup', async () => {
    const { controller, auth, cookies, req, res } = setup();
    const body = Object.assign(new LoginDto(), { email: 'a@b.example', password: 'x' });

    await expect(controller.login(body, req, res)).resolves.toEqual(result.session);
    expect(auth.login).toHaveBeenCalledWith(body, meta);
    expect(cookies.set).toHaveBeenCalledWith(res, result.cookies);
  });

  it('login: propagates service errors without setting cookies', async () => {
    const { controller, auth, cookies, req, res } = setup();
    auth.login.mockRejectedValue(new UnauthorizedException());

    await expect(
      controller.login(
        Object.assign(new LoginDto(), { email: 'a@b.example', password: 'x' }),
        req,
        res,
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(cookies.set).not.toHaveBeenCalled();
  });

  it('refresh: rotates using the refresh cookie', async () => {
    const { controller, auth, cookies, req, res } = setup();

    await expect(controller.refresh(req, res)).resolves.toEqual(result.session);
    expect(auth.refresh).toHaveBeenCalledWith('opaque-in', meta);
    expect(cookies.set).toHaveBeenCalledWith(res, result.cookies);
  });

  it('refresh: clears the cookies when the session is dead', async () => {
    const { controller, auth, cookies, req, res } = setup();
    auth.refresh.mockRejectedValue(new UnauthorizedException());

    await expect(controller.refresh(req, res)).rejects.toThrow(UnauthorizedException);
    expect(cookies.clear).toHaveBeenCalledWith(res);
  });

  it('logout: revokes the refresh token and clears the cookies', async () => {
    const { controller, auth, cookies, req, res } = setup();

    await controller.logout(req, res);

    expect(auth.logout).toHaveBeenCalledWith('opaque-in');
    expect(cookies.clear).toHaveBeenCalledWith(res);
  });

  it('me: returns the session of the current principal', async () => {
    const { controller, auth } = setup();
    const principal = { userId: 'u1', workspaceId: 'w1' };

    await expect(controller.me(principal)).resolves.toEqual(result.session);
    expect(auth.me).toHaveBeenCalledWith(principal);
  });

  it('marks every route but /me public and rate limits signup, login and refresh', () => {
    const reflector = new Reflector();
    const route = (name: string) => Reflect.get(AuthController.prototype, name) as () => void;
    const isPublic = (name: string) =>
      reflector.get<boolean | undefined>(IS_PUBLIC_KEY, route(name));
    const guards = (name: string) =>
      (Reflect.getMetadata('__guards__', route(name)) as unknown[] | undefined) ?? [];

    for (const name of ['signup', 'login', 'refresh']) {
      expect(isPublic(name)).toBe(true);
      expect(guards(name)).toContain(ThrottlerGuard);
    }
    expect(isPublic('logout')).toBe(true);
    expect(guards('logout')).not.toContain(ThrottlerGuard);
    expect(isPublic('me')).toBeUndefined();
  });
});
