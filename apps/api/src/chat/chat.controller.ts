import { Body, Controller, HttpCode, HttpStatus, Post, Res, UseGuards } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import { ACCESS_TOKEN_COOKIE, PlaygroundChatRequestSchema } from '@docubot/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserThrottlerGuard } from '../common/throttler/user-throttler.guard';
import { ChatService } from './chat.service';
import { PlaygroundChatDto } from './dto/playground-chat.dto';
import { writeSse } from './sse';

import type { AuthPrincipal } from '../auth/token.service';
import type { Response } from 'express';

/** Playground answers per user per minute (each one costs AI tokens). */
export const PLAYGROUND_RATE_LIMIT = 30;
const ONE_MINUTE_MS = 60_000;

/**
 * Chat endpoints of the dashboard. HTTP only: validation by the global pipe, tenant from the
 * verified token, and the answer streamed as Server-Sent Events (`meta`, `debug`, `token`…,
 * `sources`, `done` | `error`). Authenticated by the global `JwtAuthGuard`; the POST passes the
 * global `OriginGuard` (CSRF).
 */
@ApiTags('chat')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post('playground')
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: PLAYGROUND_RATE_LIMIT, ttl: ONE_MINUTE_MS } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask the workspace bot a question; the answer streams as SSE' })
  @ApiBody({
    schema: z.toJSONSchema(PlaygroundChatRequestSchema, { io: 'input' }) as Record<string, unknown>,
  })
  @ApiProduces('text/event-stream')
  @ApiOkResponse({ description: 'Server-Sent Events stream' })
  @ApiNotFoundResponse({ description: 'Conversation not in this workspace' })
  @ApiTooManyRequestsResponse({ description: `More than ${PLAYGROUND_RATE_LIMIT} per minute` })
  async playground(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: PlaygroundChatDto,
    @Res() res: Response,
  ): Promise<void> {
    const abort = new AbortController();
    // Errors up to here (400/404) are normal JSON responses: no byte of the stream is sent yet.
    const chat = await this.chat.playground(principal.workspaceId, body, abort.signal);
    await writeSse(res, chat.events, { abort });
  }
}
