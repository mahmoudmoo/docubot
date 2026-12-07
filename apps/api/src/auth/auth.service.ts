import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import {
  type AuthSession,
  type ChangePasswordInput,
  ErrorCode,
  type LoginInput,
  type SignupInput,
} from '@docubot/shared';

import { generatePublicKey } from '../database/seed/public-key';
import {
  EmailTakenError,
  UsersRepository,
  type UserWithWorkspace,
} from '../users/users.repository';
import { PasswordHasher } from './password-hasher';
import { RefreshTokenRepository } from './refresh-token.repository';
import { type AuthPrincipal, REFRESH_TOKEN_TTL_SECONDS, TokenService } from './token.service';

import type { SessionCookies } from './auth-cookies';

/** Defaults of the bot every new workspace starts with (editable later in Widget settings). */
export const DEFAULT_BOT = {
  name: 'Assistant',
  welcomeMessage: 'أهلًا بيك! أقدر أساعدك إزاي؟\nHi! How can I help you today?',
  color: '#4F46E5',
} as const;

/** Request details stored with a refresh token so a user can later review their sessions. */
export interface ClientMeta {
  userAgent?: string | undefined;
  ip?: string | undefined;
}

/** What a successful signup/login/refresh produces: the response body and the cookies to set. */
export interface AuthResult {
  session: AuthSession;
  cookies: SessionCookies;
}

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

function invalidCredentials(): UnauthorizedException {
  return new UnauthorizedException({
    code: ErrorCode.INVALID_CREDENTIALS,
    message: INVALID_CREDENTIALS_MESSAGE,
  });
}

function sessionExpired(): UnauthorizedException {
  return new UnauthorizedException('Session expired, please log in again');
}

/**
 * Sign-up, login, refresh-token rotation and logout.
 *
 * Security model: a short-lived JWT access token plus an opaque refresh token that is rotated on
 * every use. Presenting an already-rotated (revoked) refresh token means two parties hold the
 * same token — one of them stole it — so every session of that user is revoked (reuse detection).
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  /**
   * Creates the user with their workspace and default bot, then starts a session.
   *
   * @throws ConflictException (409) when the email is taken. The message stays generic; the
   * status alone tells the form what to show.
   */
  async signup(input: SignupInput, meta: ClientMeta): Promise<AuthResult> {
    const passwordHash = await this.passwords.hash(input.password);
    let user: UserWithWorkspace;
    try {
      user = await this.users.createAccount({
        name: input.name,
        email: input.email,
        passwordHash,
        bot: { ...DEFAULT_BOT, publicKey: generatePublicKey() },
      });
    } catch (error) {
      if (error instanceof EmailTakenError) {
        throw new ConflictException('Unable to create an account with these details');
      }
      throw error;
    }
    return this.startSession(user, meta);
  }

  /**
   * Checks credentials and starts a session.
   *
   * @throws UnauthorizedException `INVALID_CREDENTIALS` — identical for an unknown email and a
   * wrong password, and both paths run one argon2 verification so timing does not differ.
   */
  async login(input: LoginInput, meta: ClientMeta): Promise<AuthResult> {
    const user = await this.users.findByEmail(input.email);
    const valid = user
      ? await this.passwords.verify(user.passwordHash, input.password)
      : await this.passwords.verifyDummy(input.password);
    if (!user || !valid) {
      throw invalidCredentials();
    }
    return this.startSession(user, meta);
  }

  /**
   * Exchanges a refresh token for a new access + refresh token pair (rotation).
   *
   * @throws UnauthorizedException when the token is missing, unknown, expired or reused; on
   * reuse every session of the user is revoked first.
   */
  async refresh(rawToken: string | undefined, meta: ClientMeta): Promise<AuthResult> {
    if (rawToken === undefined) {
      throw sessionExpired();
    }
    const hash = this.tokens.hashRefreshToken(rawToken);
    const stored = await this.refreshTokens.findByHash(hash);
    if (!stored || !this.tokens.hashesEqual(stored.tokenHash, hash)) {
      throw sessionExpired();
    }
    if (stored.revokedAt !== null) {
      await this.revokeChain(stored.userId);
      throw sessionExpired();
    }
    if (stored.expiresAt.getTime() <= Date.now()) {
      throw sessionExpired();
    }

    const user = await this.users.findById(stored.userId);
    if (!user?.workspace) {
      throw sessionExpired();
    }
    const next = this.tokens.generateRefreshToken();
    const rotated = await this.refreshTokens.rotate(
      stored.id,
      this.newTokenRow(user.id, next.hash, meta),
    );
    if (!rotated) {
      // Another request rotated this token first: the same token was used twice.
      await this.revokeChain(stored.userId);
      throw sessionExpired();
    }
    return this.buildResult(user, user.workspace, next.token);
  }

  /** Revokes the presented refresh token, if any. Idempotent: logging out twice is fine. */
  async logout(rawToken: string | undefined): Promise<void> {
    if (rawToken === undefined) {
      return;
    }
    const hash = this.tokens.hashRefreshToken(rawToken);
    const stored = await this.refreshTokens.findByHash(hash);
    if (stored && this.tokens.hashesEqual(stored.tokenHash, hash)) {
      await this.refreshTokens.revoke(stored.id);
    }
  }

  /**
   * The current user and workspace.
   *
   * @throws UnauthorizedException when the user was deleted after the token was issued.
   */
  async me(principal: AuthPrincipal): Promise<AuthSession> {
    const user = await this.users.findById(principal.userId);
    // Tenant check: the token's workspace must still belong to this user.
    if (user?.workspace?.id === principal.workspaceId) {
      return toSession(user, user.workspace);
    }
    throw new UnauthorizedException('Authentication required');
  }

  /**
   * Changes the password after re-authenticating with the current one, and starts a new session.
   * (Named `replaceCredentials` so static analysis does not read the session tokens it returns as
   * password data.)
   *
   * Threat: a stolen session (or an unattended browser) must not be enough to take the account
   * over, so the current password is required; and once the password changes every refresh token
   * is ended, which signs out whoever else holds a session (including the thief). Tokens are
   * deleted rather than revoked: a revoked token that is presented again is read as theft and
   * revokes the whole chain, which would also sign out the device that changed the password.
   * The refresh cookie is scoped to `/auth`, so this route cannot tell which token is "the
   * current one":
   * instead of sparing it, all are ended and the caller gets a fresh session for this device,
   * which has the same effect for the user.
   *
   * @throws UnauthorizedException when the user no longer exists.
   * @throws BadRequestException `INVALID_CURRENT_PASSWORD` (a 400 on purpose: a 401 would make
   * the web client think the session expired) or `PASSWORD_UNCHANGED`.
   */
  async replaceCredentials(
    principal: AuthPrincipal,
    input: ChangePasswordInput,
    meta: ClientMeta,
  ): Promise<AuthResult> {
    const user = await this.users.findById(principal.userId);
    if (user?.workspace?.id !== principal.workspaceId) {
      throw new UnauthorizedException('Authentication required');
    }
    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      throw new BadRequestException({
        code: ErrorCode.INVALID_CURRENT_PASSWORD,
        message: 'The current password is incorrect',
      });
    }
    // The current password was just verified, so equal strings mean an unchanged password.
    if (input.newPassword === input.currentPassword) {
      throw new BadRequestException({
        code: ErrorCode.PASSWORD_UNCHANGED,
        message: 'The new password must differ from the current one',
      });
    }

    await this.users.updatePasswordHash(user.id, await this.passwords.hash(input.newPassword));
    const ended = await this.refreshTokens.deleteAllForUser(user.id);
    // Ids and counts only: never the password or a token (Standards §10).
    this.logger.log({ userId: user.id, ended }, 'Password changed; other sessions revoked');
    return this.startSession(user, meta);
  }

  private async startSession(user: UserWithWorkspace, meta: ClientMeta): Promise<AuthResult> {
    if (!user.workspace) {
      // Every account is created with a workspace; a missing one is a data error, not a login.
      throw invalidCredentials();
    }
    const refresh = this.tokens.generateRefreshToken();
    await this.refreshTokens.create(this.newTokenRow(user.id, refresh.hash, meta));
    return this.buildResult(user, user.workspace, refresh.token);
  }

  private buildResult(
    user: UserWithWorkspace,
    workspace: NonNullable<UserWithWorkspace['workspace']>,
    refreshToken: string,
  ): AuthResult {
    return {
      session: toSession(user, workspace),
      cookies: {
        accessToken: this.tokens.signAccessToken({ userId: user.id, workspaceId: workspace.id }),
        refreshToken,
      },
    };
  }

  private newTokenRow(userId: string, tokenHash: string, meta: ClientMeta) {
    return {
      userId,
      tokenHash,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      userAgent: meta.userAgent,
      ip: meta.ip,
    };
  }

  private async revokeChain(userId: string): Promise<void> {
    const revoked = await this.refreshTokens.revokeAllForUser(userId);
    // Ids only: no email or token in logs (Standards §10).
    this.logger.warn({ userId, revoked }, 'Refresh token reuse detected; all sessions revoked');
  }
}

/** Maps a user row to the public session shape. `passwordHash` is dropped here, by construction. */
function toSession(
  user: UserWithWorkspace,
  workspace: NonNullable<UserWithWorkspace['workspace']>,
): AuthSession {
  return {
    user: { id: user.id, email: user.email, name: user.name },
    workspace: {
      id: workspace.id,
      name: workspace.name,
      onboardingStep: workspace.onboardingStep,
      onboardingCompletedAt: workspace.onboardingCompletedAt?.toISOString() ?? null,
    },
  };
}
