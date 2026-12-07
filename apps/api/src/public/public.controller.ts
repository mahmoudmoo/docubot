import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Options,
  Param,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  type WidgetConfig,
  WidgetChatRequestSchema,
  WidgetConfigSchema,
  type WidgetFeedbackResponse,
  WidgetFeedbackRequestSchema,
  WidgetFeedbackResponseSchema,
  type WidgetLeadResponse,
  WidgetLeadRequestSchema,
  WidgetLeadResponseSchema,
} from '@docubot/shared';

import { writeSse } from '../chat/sse';
import { CurrentWidgetBot } from './current-widget-bot.decorator';
import { WidgetChatDto, WidgetFeedbackDto, WidgetLeadDto } from './dto/widget.dto';
import { BotOriginGuard } from './guards/bot-origin.guard';
import { LeadRateLimitGuard } from './guards/lead-rate-limit.guard';
import { WidgetRateLimitGuard } from './guards/widget-rate-limit.guard';
import { PublicService } from './public.service';
import { WidgetRoute } from './widget-route.decorator';

import type { WidgetBot } from './public.repository';
import type { Response } from 'express';

const schema = (zod: z.ZodType, io: 'input' | 'output') => ({
  schema: z.toJSONSchema(zod, { io }) as Record<string, unknown>,
});

/**
 * The public API the embeddable widget calls from customer sites. HTTP only: every route passes
 * `BotOriginGuard` (bot from the public key + `Origin` in its allowed domains + per-bot CORS),
 * bodies are validated by the global pipe, and the rules live in `PublicService`. No cookies,
 * no session (`@WidgetRoute()`).
 */
@ApiTags('public widget')
@WidgetRoute()
@UseGuards(BotOriginGuard)
@Controller('public/bots/:publicKey')
export class PublicController {
  constructor(private readonly service: PublicService) {}

  /** CORS preflight: the guard has already checked the origin and set the headers. */
  @Options(['config', 'chat', 'messages/:messageId/feedback', 'conversations/:conversationId/lead'])
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'CORS preflight for an allowed origin' })
  preflight(): void {
    // Nothing to do: BotOriginGuard has answered the CORS checks and headers.
  }

  @Get('config')
  // Short private cache: settings changes reach visitors within a minute.
  @Header('Cache-Control', 'private, max-age=60')
  @ApiOperation({ summary: 'Public settings the widget renders' })
  @ApiOkResponse(schema(WidgetConfigSchema, 'output'))
  @ApiNotFoundResponse({ description: 'Unknown or rotated public key' })
  @ApiForbiddenResponse({ description: 'ORIGIN_NOT_ALLOWED' })
  config(@CurrentWidgetBot() bot: WidgetBot): WidgetConfig {
    return this.service.config(bot);
  }

  @Post('chat')
  @UseGuards(WidgetRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask the bot; the answer streams as SSE (meta, token…, sources, done)' })
  @ApiBody(schema(WidgetChatRequestSchema, 'input'))
  @ApiProduces('text/event-stream')
  @ApiOkResponse({ description: 'Server-Sent Events stream' })
  @ApiNotFoundResponse({ description: "Conversation is not this visitor's" })
  @ApiTooManyRequestsResponse({ description: 'Visitor or bot limit reached (Retry-After)' })
  async chat(
    @CurrentWidgetBot() bot: WidgetBot,
    @Body() body: WidgetChatDto,
    @Res() res: Response,
  ): Promise<void> {
    const abort = new AbortController();
    // Errors up to here (400/404) are normal JSON responses: no byte of the stream is sent yet.
    const chat = await this.service.chat(bot, body, abort.signal);
    await writeSse(res, chat.events, { abort });
  }

  @Patch('messages/:messageId/feedback')
  @ApiOperation({ summary: "Rate an answer in the visitor's own conversation" })
  @ApiBody(schema(WidgetFeedbackRequestSchema, 'input'))
  @ApiOkResponse(schema(WidgetFeedbackResponseSchema, 'output'))
  @ApiNotFoundResponse({ description: "Message is not in the visitor's conversations" })
  feedback(
    @CurrentWidgetBot() bot: WidgetBot,
    @Param('messageId') messageId: string,
    @Body() body: WidgetFeedbackDto,
  ): Promise<WidgetFeedbackResponse> {
    return this.service.feedback(bot, messageId, body);
  }

  @Post('conversations/:conversationId/lead')
  @UseGuards(LeadRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Leave the visitor's email on an unanswered conversation" })
  @ApiBody(schema(WidgetLeadRequestSchema, 'input'))
  @ApiOkResponse(schema(WidgetLeadResponseSchema, 'output'))
  @ApiNotFoundResponse({ description: "Conversation is not this visitor's" })
  @ApiConflictResponse({ description: 'Conversation was answered, or lead capture is off' })
  @ApiTooManyRequestsResponse({ description: '5 per hour per visitor (Retry-After)' })
  lead(
    @CurrentWidgetBot() bot: WidgetBot,
    @Param('conversationId') conversationId: string,
    @Body() body: WidgetLeadDto,
  ): Promise<WidgetLeadResponse> {
    return this.service.saveLead(bot, conversationId, body);
  }
}
