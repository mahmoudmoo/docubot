import { Body, Controller, HttpCode, HttpStatus, Patch, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import { ACCESS_TOKEN_COOKIE, ChangePasswordSchema } from '@docubot/shared';

import { AuthCookies } from '../auth/auth-cookies';
import { AuthService } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserThrottlerGuard } from '../common/throttler/user-throttler.guard';
import { ChangePasswordDto } from './dto/change-password.dto';

import type { AuthPrincipal } from '../auth/token.service';
import type { Request, Response } from 'express';

/** Password changes per user per hour: a stolen session must not be able to guess the old one. */
export const CHANGE_PASSWORD_RATE_LIMIT = 5;
const ONE_HOUR_MS = 3_600_000;

/**
 * The signed-in user's own account. HTTP only: the rules live in `AuthService`, which owns
 * passwords and sessions. Authenticated by the global `JwtAuthGuard`; the PATCH passes the
 * global `OriginGuard` (CSRF).
 */
@ApiTags('account')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('account')
export class AccountController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: AuthCookies,
  ) {}

  @Patch('password')
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: CHANGE_PASSWORD_RATE_LIMIT, ttl: ONE_HOUR_MS } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Change the password, sign every other device out and keep this one signed in',
  })
  @ApiBody({
    schema: z.toJSONSchema(ChangePasswordSchema, { io: 'input' }) as Record<string, unknown>,
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Wrong current password, or the new one is unchanged' })
  @ApiTooManyRequestsResponse({ description: `More than ${CHANGE_PASSWORD_RATE_LIMIT} per hour` })
  async changePassword(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const result = await this.auth.replaceCredentials(principal, body, {
      userAgent: req.get('user-agent'),
      ip: req.ip,
    });
    this.cookies.set(res, result.cookies);
  }
}
