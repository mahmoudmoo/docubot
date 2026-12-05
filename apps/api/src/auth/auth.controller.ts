import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type AuthSession,
  AuthSessionSchema,
  LoginSchema,
  SignupSchema,
} from '@docubot/shared';

import { AuthCookies } from './auth-cookies';
import { type AuthResult, AuthService, type ClientMeta } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { LoginDto } from './dto/login.dto';
import { SignupDto } from './dto/signup.dto';

import type { AuthPrincipal } from './token.service';
import type { Request, Response } from 'express';

/** OpenAPI views of the shared Zod schemas, so Swagger documents exactly what is validated. */
const schemaOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
const SESSION_DOC = { schema: schemaOf(AuthSessionSchema) };

function clientMeta(req: Request): ClientMeta {
  return { userAgent: req.get('user-agent'), ip: req.ip };
}

/**
 * Session endpoints. HTTP only: cookies in, cookies out; every decision lives in `AuthService`.
 * signup/login/refresh are rate limited per IP (brute force, credential stuffing) through a
 * Postgres-backed throttler, and every POST passes the global `OriginGuard` (CSRF).
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: AuthCookies,
  ) {}

  @Post('signup')
  @Public()
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an account, its workspace and bot; starts a session' })
  @ApiBody({ schema: schemaOf(SignupSchema) })
  @ApiCreatedResponse(SESSION_DOC)
  async signup(
    @Body() body: SignupDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    return this.respond(res, await this.auth.signup(body, clientMeta(req)));
  }

  @Post('login')
  @Public()
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in with email and password; starts a session' })
  @ApiBody({ schema: schemaOf(LoginSchema) })
  @ApiOkResponse(SESSION_DOC)
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    return this.respond(res, await this.auth.login(body, clientMeta(req)));
  }

  @Post('refresh')
  @Public()
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh-token cookie and issue a new access token' })
  @ApiOkResponse(SESSION_DOC)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    try {
      const result = await this.auth.refresh(this.cookies.readRefreshToken(req), clientMeta(req));
      return this.respond(res, result);
    } catch (error) {
      // A dead session must not linger in the browser, or the web middleware would keep
      // treating the user as logged in and loop between login and dashboard.
      this.cookies.clear(res);
      throw error;
    }
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the refresh token and clear the session cookies' })
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(this.cookies.readRefreshToken(req));
    this.cookies.clear(res);
  }

  @Get('me')
  @ApiCookieAuth(ACCESS_TOKEN_COOKIE)
  @ApiOperation({ summary: 'The logged-in user and their workspace' })
  @ApiOkResponse(SESSION_DOC)
  me(@CurrentUser() principal: AuthPrincipal): Promise<AuthSession> {
    return this.auth.me(principal);
  }

  private respond(res: Response, result: AuthResult): AuthSession {
    this.cookies.set(res, result.cookies);
    return result.session;
  }
}
