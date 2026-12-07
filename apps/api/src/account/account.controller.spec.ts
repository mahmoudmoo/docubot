import { Reflector } from '@nestjs/core';
import { THROTTLER_LIMIT, THROTTLER_TTL } from '@nestjs/throttler/dist/throttler.constants';

import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { AccountController, CHANGE_PASSWORD_RATE_LIMIT } from './account.controller';
import { ChangePasswordDto } from './dto/change-password.dto';

import type { AuthCookies } from '../auth/auth-cookies';
import type { AuthResult, AuthService } from '../auth/auth.service';
import type { Request, Response } from 'express';

const result: AuthResult = {
  session: {
    user: { id: 'u1', email: 'a@b.example', name: 'A' },
    workspace: { id: 'w1', name: null, onboardingStep: 1, onboardingCompletedAt: null },
  },
  cookies: { accessToken: 'jwt', refreshToken: 'opaque' },
};
const principal = { userId: 'u1', workspaceId: 'w1' };

function setup() {
  const auth = { replaceCredentials: jest.fn().mockResolvedValue(result) };
  const cookies = { set: jest.fn() };
  const controller = new AccountController(
    auth as unknown as AuthService,
    cookies as unknown as AuthCookies,
  );
  const req = {
    ip: '203.0.113.9',
    get: (name: string) => (name === 'user-agent' ? 'jest-agent' : undefined),
  } as unknown as Request;
  const fakeRes: unknown = {};
  return { controller, auth, cookies, req, res: fakeRes as Response };
}

describe('AccountController', () => {
  it('changePassword: acts for the principal, passes client meta, sets the fresh session cookies', async () => {
    const { controller, auth, cookies, req, res } = setup();
    const body = Object.assign(new ChangePasswordDto(), {
      currentPassword: 'old-password-1',
      newPassword: 'new-password-2',
    });

    await expect(controller.changePassword(principal, body, req, res)).resolves.toBeUndefined();

    expect(auth.replaceCredentials).toHaveBeenCalledWith(principal, body, {
      userAgent: 'jest-agent',
      ip: '203.0.113.9',
    });
    expect(cookies.set).toHaveBeenCalledWith(res, result.cookies);
  });

  it('changePassword: sets no cookie when the change is refused', async () => {
    const { controller, auth, cookies, req, res } = setup();
    auth.replaceCredentials.mockRejectedValue(new Error('wrong password'));

    await expect(
      controller.changePassword(principal, new ChangePasswordDto(), req, res),
    ).rejects.toThrow('wrong password');
    expect(cookies.set).not.toHaveBeenCalled();
  });

  it('is authenticated and limited to 5 per hour per user', () => {
    const route = Reflect.get(
      AccountController.prototype,
      'changePassword',
    ) as unknown as () => void;
    expect(new Reflector().get<boolean | undefined>(IS_PUBLIC_KEY, route)).toBeUndefined();
    expect(CHANGE_PASSWORD_RATE_LIMIT).toBe(5);
    expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, route)).toBe(5);
    expect(Reflect.getMetadata(`${THROTTLER_TTL}default`, route)).toBe(3_600_000);
  });
});
