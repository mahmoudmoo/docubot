import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type Bot,
  BotSchema,
  type RotateKeyResponse,
  RotateKeyResponseSchema,
  UpdateBotSchema,
} from '@docubot/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { BotsService } from './bots.service';
import { UpdateBotDto } from './dto/update-bot.dto';

import type { AuthPrincipal } from '../auth/token.service';

const schemaOf = (schema: z.ZodType, io: 'input' | 'output' = 'input') =>
  z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as Record<string, unknown>;

/** The current workspace's bot. HTTP only; rules live in `BotsService`. */
@ApiTags('bot')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('bot')
export class BotsController {
  constructor(private readonly bots: BotsService) {}

  @Get()
  @ApiOperation({ summary: 'The bot settings, including its public key' })
  @ApiOkResponse({ schema: schemaOf(BotSchema, 'output') })
  get(@CurrentUser() principal: AuthPrincipal): Promise<Bot> {
    return this.bots.get(principal.workspaceId);
  }

  @Patch()
  @ApiOperation({ summary: 'Update the bot settings' })
  @ApiBody({ schema: schemaOf(UpdateBotSchema) })
  @ApiOkResponse({ schema: schemaOf(BotSchema, 'output') })
  update(@CurrentUser() principal: AuthPrincipal, @Body() body: UpdateBotDto): Promise<Bot> {
    return this.bots.update(principal.workspaceId, body);
  }

  @Post('rotate-key')
  @HttpCode(200)
  @ApiOperation({ summary: 'Issue a new public key; the old one stops working' })
  @ApiOkResponse({ schema: schemaOf(RotateKeyResponseSchema, 'output') })
  rotateKey(@CurrentUser() principal: AuthPrincipal): Promise<RotateKeyResponse> {
    return this.bots.rotateKey(principal.workspaceId);
  }
}
