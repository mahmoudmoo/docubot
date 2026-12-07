import {
  BadRequestException,
  ConflictException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import {
  EmailTakenError,
  type UserWithWorkspace,
  type UsersRepository,
} from '../users/users.repository';
import { AuthService, DEFAULT_BOT } from './auth.service';

import type { PasswordHasher } from './password-hasher';
import type { RefreshTokenRepository, StoredRefreshToken } from './refresh-token.repository';
import type { TokenService } from './token.service';

const workspace = {
  id: 'ws_1',
  name: null,
  onboardingStep: 1,
  onboardingCompletedAt: null,
};
const user: UserWithWorkspace = {
  id: 'user_1',
  email: 'owner@clinic.example',
  name: 'Owner',
  passwordHash: '$argon2id$hash',
  workspace,
};

const meta = { userAgent: 'jest', ip: '203.0.113.7' };
const HASH = 'a'.repeat(64);

function storedToken(overrides: Partial<StoredRefreshToken> = {}): StoredRefreshToken {
  return {
    id: 'rt_1',
    userId: 'user_1',
    tokenHash: HASH,
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    ...overrides,
  };
}

function setup() {
  const users = {
    findByEmail: jest.fn().mockResolvedValue(user),
    findById: jest.fn().mockResolvedValue(user),
    createAccount: jest.fn().mockResolvedValue(user),
    updatePasswordHash: jest.fn().mockResolvedValue(undefined),
  };
  const refreshTokens = {
    create: jest.fn().mockResolvedValue(storedToken()),
    findByHash: jest.fn().mockResolvedValue(storedToken()),
    rotate: jest.fn().mockResolvedValue(storedToken({ id: 'rt_2' })),
    revoke: jest.fn().mockResolvedValue(undefined),
    revokeAllForUser: jest.fn().mockResolvedValue(3),
    deleteAllForUser: jest.fn().mockResolvedValue(2),
  };
  const passwords = {
    hash: jest.fn().mockResolvedValue('$argon2id$new'),
    verify: jest.fn().mockResolvedValue(true),
    verifyDummy: jest.fn().mockResolvedValue(false),
  };
  const tokens = {
    signAccessToken: jest.fn().mockReturnValue('access.jwt'),
    generateRefreshToken: jest.fn().mockReturnValue({ token: 'new-refresh', hash: 'b'.repeat(64) }),
    hashRefreshToken: jest.fn().mockReturnValue(HASH),
    hashesEqual: jest.fn((a: string, b: string) => a === b),
  };
  const service = new AuthService(
    users as unknown as UsersRepository,
    refreshTokens as unknown as RefreshTokenRepository,
    passwords as unknown as PasswordHasher,
    tokens as unknown as TokenService,
  );
  return { service, users, refreshTokens, passwords, tokens };
}

const expectedSession = {
  user: { id: 'user_1', email: 'owner@clinic.example', name: 'Owner' },
  workspace: { id: 'ws_1', name: null, onboardingStep: 1, onboardingCompletedAt: null },
};

describe('AuthService', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  describe('signup', () => {
    const input = { name: 'Owner', email: 'owner@clinic.example', password: 'longenough' };

    it('hashes the password, creates user + workspace + default bot and starts a session', async () => {
      const { service, users, passwords, refreshTokens, tokens } = setup();

      const result = await service.signup(input, meta);

      expect(passwords.hash).toHaveBeenCalledWith('longenough');
      expect(users.createAccount).toHaveBeenCalledWith({
        name: 'Owner',
        email: 'owner@clinic.example',
        passwordHash: '$argon2id$new',
        bot: {
          ...DEFAULT_BOT,
          publicKey: expect.stringMatching(/^bot_[A-Za-z0-9]{16}$/) as unknown,
        },
      });
      expect(refreshTokens.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user_1', tokenHash: 'b'.repeat(64), ...meta }),
      );
      expect(tokens.signAccessToken).toHaveBeenCalledWith({
        userId: 'user_1',
        workspaceId: 'ws_1',
      });
      expect(result).toEqual({
        session: expectedSession,
        cookies: { accessToken: 'access.jwt', refreshToken: 'new-refresh' },
      });
      expect(JSON.stringify(result)).not.toContain('argon2');
    });

    it('gives the default bot a bilingual welcome message and the brand colour', () => {
      expect(DEFAULT_BOT.name).toBe('Assistant');
      expect(DEFAULT_BOT.color).toBe('#4F46E5');
      expect(DEFAULT_BOT.welcomeMessage).toMatch(/[؀-ۿ]/);
      expect(DEFAULT_BOT.welcomeMessage).toMatch(/How can I help/);
    });

    it('stores the refresh token for 7 days', async () => {
      const { service, refreshTokens } = setup();
      const before = Date.now();

      await service.signup(input, meta);

      const [[row]] = refreshTokens.create.mock.calls as [[{ expiresAt: Date }]];
      const ttl = row.expiresAt.getTime() - before;
      expect(ttl).toBeGreaterThanOrEqual(7 * 24 * 3600 * 1000 - 1000);
      expect(ttl).toBeLessThanOrEqual(7 * 24 * 3600 * 1000 + 1000);
    });

    it('maps a duplicate email to 409 with a generic message', async () => {
      const { service, users, refreshTokens } = setup();
      users.createAccount.mockRejectedValue(new EmailTakenError());

      const error = await service.signup(input, meta).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).message).not.toContain('owner@clinic.example');
      expect(refreshTokens.create).not.toHaveBeenCalled();
    });

    it('rethrows unexpected repository errors', async () => {
      const { service, users } = setup();
      users.createAccount.mockRejectedValue(new Error('db down'));

      await expect(service.signup(input, meta)).rejects.toThrow('db down');
    });
  });

  describe('login', () => {
    const input = { email: 'owner@clinic.example', password: 'longenough' };

    it('starts a session for valid credentials', async () => {
      const { service, passwords } = setup();

      const result = await service.login(input, meta);

      expect(passwords.verify).toHaveBeenCalledWith('$argon2id$hash', 'longenough');
      expect(result.session).toEqual(expectedSession);
    });

    it('rejects a wrong password with INVALID_CREDENTIALS', async () => {
      const { service, passwords, refreshTokens } = setup();
      passwords.verify.mockResolvedValue(false);

      await expect(service.login(input, meta)).rejects.toMatchObject({
        response: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
      });
      expect(refreshTokens.create).not.toHaveBeenCalled();
    });

    it('rejects an unknown email identically, after a dummy hash verification', async () => {
      const { service, users, passwords } = setup();
      users.findByEmail.mockResolvedValue(null);

      await expect(service.login(input, meta)).rejects.toMatchObject({
        response: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
      });
      expect(passwords.verifyDummy).toHaveBeenCalledWith('longenough');
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('refuses an account without a workspace', async () => {
      const { service, users } = setup();
      users.findByEmail.mockResolvedValue({ ...user, workspace: null });

      await expect(service.login(input, meta)).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('refresh', () => {
    it('rotates the token and issues a new pair', async () => {
      const { service, refreshTokens } = setup();

      const result = await service.refresh('old-refresh', meta);

      expect(refreshTokens.rotate).toHaveBeenCalledWith(
        'rt_1',
        expect.objectContaining({ userId: 'user_1', tokenHash: 'b'.repeat(64) }),
      );
      expect(result.cookies).toEqual({ accessToken: 'access.jwt', refreshToken: 'new-refresh' });
      expect(result.session).toEqual(expectedSession);
    });

    it('rejects a missing cookie', async () => {
      const { service, refreshTokens } = setup();

      await expect(service.refresh(undefined, meta)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokens.findByHash).not.toHaveBeenCalled();
    });

    it('rejects an unknown token', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.findByHash.mockResolvedValue(null);

      await expect(service.refresh('nope', meta)).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects when the constant-time hash check fails', async () => {
      const { service, tokens } = setup();
      tokens.hashesEqual.mockReturnValue(false);

      await expect(service.refresh('x', meta)).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('detects reuse of a revoked token and revokes every session of the user', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.findByHash.mockResolvedValue(storedToken({ revokedAt: new Date() }));

      await expect(service.refresh('stolen', meta)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith('user_1');
      expect(refreshTokens.rotate).not.toHaveBeenCalled();
      // Logged with ids only: no email, no token.
      expect(warn).toHaveBeenCalledWith({ userId: 'user_1', revoked: 3 }, expect.any(String));
    });

    it('rejects an expired token without revoking anything', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.findByHash.mockResolvedValue(
        storedToken({ expiresAt: new Date(Date.now() - 1) }),
      );

      await expect(service.refresh('old', meta)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokens.revokeAllForUser).not.toHaveBeenCalled();
    });

    it('rejects when the user no longer exists', async () => {
      const { service, users } = setup();
      users.findById.mockResolvedValue(null);

      await expect(service.refresh('x', meta)).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('treats a lost rotation race as reuse', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.rotate.mockResolvedValue(null);

      await expect(service.refresh('x', meta)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith('user_1');
    });
  });

  describe('logout', () => {
    it('revokes the presented token', async () => {
      const { service, refreshTokens } = setup();

      await service.logout('current');

      expect(refreshTokens.revoke).toHaveBeenCalledWith('rt_1');
    });

    it('does nothing without a cookie or for an unknown token', async () => {
      const { service, refreshTokens } = setup();
      await service.logout(undefined);
      refreshTokens.findByHash.mockResolvedValue(null);
      await service.logout('unknown');

      expect(refreshTokens.revoke).not.toHaveBeenCalled();
    });
  });

  describe('me', () => {
    it('returns the session of the principal', async () => {
      const { service } = setup();

      await expect(service.me({ userId: 'user_1', workspaceId: 'ws_1' })).resolves.toEqual(
        expectedSession,
      );
    });

    it('serialises the onboarding completion date', async () => {
      const { service, users } = setup();
      const done = new Date('2026-12-01T10:00:00.000Z');
      users.findById.mockResolvedValue({
        ...user,
        workspace: { ...workspace, onboardingStep: 4, onboardingCompletedAt: done },
      });

      const session = await service.me({ userId: 'user_1', workspaceId: 'ws_1' });

      expect(session.workspace.onboardingCompletedAt).toBe('2026-12-01T10:00:00.000Z');
    });

    it.each([
      ['the user is gone', null],
      [
        'the token names another workspace',
        { ...user, workspace: { ...workspace, id: 'ws_other' } },
      ],
    ])('rejects when %s', async (_case, found) => {
      const { service, users } = setup();
      users.findById.mockResolvedValue(found);

      await expect(service.me({ userId: 'user_1', workspaceId: 'ws_1' })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('changePassword', () => {
    const principal = { userId: 'user_1', workspaceId: 'ws_1' };
    const input = { currentPassword: 'old-password-1', newPassword: 'new-password-2' };

    it('verifies the current password, stores the new hash, ends every session, issues a fresh one', async () => {
      const { service, users, passwords, refreshTokens } = setup();

      const result = await service.replaceCredentials(principal, input, meta);

      expect(passwords.verify).toHaveBeenCalledWith('$argon2id$hash', 'old-password-1');
      expect(passwords.hash).toHaveBeenCalledWith('new-password-2');
      expect(users.updatePasswordHash).toHaveBeenCalledWith('user_1', '$argon2id$new');
      expect(refreshTokens.deleteAllForUser).toHaveBeenCalledWith('user_1');
      // The new session is created after the revocation, so it survives it.
      expect(refreshTokens.create).toHaveBeenCalledTimes(1);
      expect(refreshTokens.deleteAllForUser.mock.invocationCallOrder[0]).toBeLessThan(
        refreshTokens.create.mock.invocationCallOrder[0] ?? 0,
      );
      expect(result.cookies).toEqual({ accessToken: 'access.jwt', refreshToken: 'new-refresh' });
      expect(result.session).toEqual(expectedSession);
    });

    it('rejects a wrong current password with a 400 (never 401) and changes nothing', async () => {
      const { service, users, passwords, refreshTokens } = setup();
      passwords.verify.mockResolvedValue(false);

      const failure = service.replaceCredentials(principal, input, meta);

      await expect(failure).rejects.toBeInstanceOf(BadRequestException);
      await expect(failure).rejects.toMatchObject({
        response: { code: 'INVALID_CURRENT_PASSWORD' },
      });
      expect(users.updatePasswordHash).not.toHaveBeenCalled();
      expect(refreshTokens.deleteAllForUser).not.toHaveBeenCalled();
    });

    it('rejects a new password equal to the current one', async () => {
      const { service, users, refreshTokens } = setup();

      await expect(
        service.replaceCredentials(
          principal,
          { currentPassword: 'same-password-1', newPassword: 'same-password-1' },
          meta,
        ),
      ).rejects.toMatchObject({ response: { code: 'PASSWORD_UNCHANGED' } });
      expect(users.updatePasswordHash).not.toHaveBeenCalled();
      expect(refreshTokens.deleteAllForUser).not.toHaveBeenCalled();
    });

    it('rejects a token whose user was deleted or belongs to another workspace', async () => {
      const gone = setup();
      gone.users.findById.mockResolvedValue(null);
      await expect(gone.service.replaceCredentials(principal, input, meta)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

      const foreign = setup();
      await expect(
        foreign.service.replaceCredentials({ userId: 'user_1', workspaceId: 'other' }, input, meta),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(foreign.users.updatePasswordHash).not.toHaveBeenCalled();
    });
  });
});
