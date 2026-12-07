import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type ConversationCounts,
  ConversationCountsSchema,
  type ConversationDetail,
  ConversationDetailSchema,
  type ConversationList,
  ConversationListSchema,
  type ConversationMessage,
  ConversationMessageSchema,
  MessageFeedbackRequestSchema,
} from '@docubot/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ConversationsService } from './conversations.service';
import { ListConversationsQueryDto, MessageFeedbackDto } from './dto/conversations.dto';

import type { AuthPrincipal } from '../auth/token.service';

const out = (schema: z.ZodType) => ({
  schema: z.toJSONSchema(schema, { io: 'output' }) as Record<string, unknown>,
});

/**
 * Conversations of the current workspace. HTTP only: the tenant comes from the verified token
 * and every rule lives in `ConversationsService`. Authenticated by the global `JwtAuthGuard`.
 */
@ApiTags('conversations')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller()
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get('conversations')
  @ApiOperation({ summary: 'Conversations, newest activity first (cursor pagination)' })
  @ApiOkResponse(out(ConversationListSchema))
  @ApiBadRequestResponse({ description: 'Invalid filter, limit or cursor' })
  list(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: ListConversationsQueryDto,
  ): Promise<ConversationList> {
    return this.conversations.list(principal.workspaceId, query);
  }

  // Declared before `conversations/:id` so "counts" is not read as an id.
  @Get('conversations/counts')
  @ApiOperation({ summary: 'Conversation counts per filter (all, unanswered, negative)' })
  @ApiOkResponse(out(ConversationCountsSchema))
  counts(@CurrentUser() principal: AuthPrincipal): Promise<ConversationCounts> {
    return this.conversations.counts(principal.workspaceId);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'A conversation with its messages (oldest first) and lead email' })
  @ApiOkResponse(out(ConversationDetailSchema))
  @ApiNotFoundResponse({ description: 'Not in this workspace' })
  get(
    @CurrentUser() principal: AuthPrincipal,
    @Param('id') id: string,
  ): Promise<ConversationDetail> {
    return this.conversations.get(principal.workspaceId, id);
  }

  @Patch('messages/:id/feedback')
  @ApiOperation({ summary: 'Rate an assistant answer 👍/👎 (NONE clears the rating)' })
  @ApiBody({
    schema: z.toJSONSchema(MessageFeedbackRequestSchema, { io: 'input' }) as Record<
      string,
      unknown
    >,
  })
  @ApiOkResponse(out(ConversationMessageSchema))
  @ApiBadRequestResponse({ description: 'Invalid body, or the message is not an assistant answer' })
  @ApiNotFoundResponse({ description: 'Not in this workspace' })
  feedback(
    @CurrentUser() principal: AuthPrincipal,
    @Param('id') id: string,
    @Body() body: MessageFeedbackDto,
  ): Promise<ConversationMessage> {
    return this.conversations.setFeedback(principal.workspaceId, id, body.feedback);
  }
}
