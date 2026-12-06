import { Injectable, NotFoundException } from '@nestjs/common';

import {
  ErrorCode,
  type WidgetChatRequest,
  type WidgetConfig,
  type WidgetFeedbackRequest,
  type WidgetFeedbackResponse,
  type WidgetLanguage,
} from '@docubot/shared';

import { ChatEngine, type ChatStream } from '../chat/chat.engine';
import { ConversationsService } from '../conversations/conversations.service';
import { PUBLIC_KEY_PATTERN } from '../database/seed/public-key';
import { PublicRepository, type WidgetBot } from './public.repository';

import type { DefaultLanguage } from '../generated/prisma/client';

const LANGUAGE: Record<DefaultLanguage, WidgetLanguage> = { AUTO: 'auto', EN: 'en', AR: 'ar' };

const notFound = (what: string): NotFoundException =>
  new NotFoundException({ code: ErrorCode.NOT_FOUND, message: `${what} not found` });

/**
 * Use cases of the public widget API. The tenant is always the bot behind the public key
 * (resolved by `BotOriginGuard`); the visitor id from the widget only ever narrows access
 * further, to that visitor's own conversations. Answering and rating reuse the dashboard's
 * `ChatEngine` and `ConversationsService`, so the widget gets the exact same RAG pipeline.
 */
@Injectable()
export class PublicService {
  constructor(
    private readonly repository: PublicRepository,
    private readonly engine: ChatEngine,
    private readonly conversations: ConversationsService,
  ) {}

  /**
   * The bot of a public key. Keys that do not even look like one skip the database.
   *
   * @throws NotFoundException for an unknown or rotated-away key.
   */
  async findBot(publicKey: string): Promise<WidgetBot> {
    const bot = PUBLIC_KEY_PATTERN.test(publicKey)
      ? await this.repository.findBotByPublicKey(publicKey)
      : null;
    if (!bot) {
      throw notFound('Bot');
    }
    return bot;
  }

  /**
   * What the widget renders. Built field by field so ids, allowed domains, the threshold and
   * owner data can never leak into a payload every visitor can read.
   */
  config(bot: WidgetBot): WidgetConfig {
    return {
      name: bot.name,
      businessName: bot.businessName ?? bot.name,
      welcomeMessage: bot.welcomeMessage,
      color: bot.color,
      suggestedQuestions: [...bot.suggestedQuestions],
      language: LANGUAGE[bot.defaultLanguage],
    };
  }

  /**
   * Starts a streamed answer for a visitor (no retrieval `debug` details: those are owner-only).
   *
   * Security: the conversation id comes from the visitor's browser, so it is only accepted when
   * that same visitor started it with this bot; anything else is a 404 that does not reveal
   * whether the conversation exists.
   *
   * @throws NotFoundException when the conversation is not the visitor's.
   * @throws BadRequestException for an empty or over-long question (from the engine).
   */
  async chat(bot: WidgetBot, body: WidgetChatRequest, signal: AbortSignal): Promise<ChatStream> {
    if (
      body.conversationId !== undefined &&
      !(await this.repository.visitorOwnsConversation(bot, body.conversationId, body.visitorId))
    ) {
      throw notFound('Conversation');
    }
    return this.engine.answer({
      workspaceId: bot.workspaceId,
      botId: bot.id,
      ...(body.conversationId === undefined ? {} : { conversationId: body.conversationId }),
      question: body.message,
      source: 'WIDGET',
      visitorId: body.visitorId,
      debug: false,
      signal,
    });
  }

  /**
   * Rates an answer of the visitor's own conversation (👍/👎, or `NONE` to clear).
   *
   * @throws NotFoundException when the message is not in one of the visitor's conversations.
   * @throws BadRequestException when the message is the visitor's own question.
   */
  async feedback(
    bot: WidgetBot,
    messageId: string,
    body: WidgetFeedbackRequest,
  ): Promise<WidgetFeedbackResponse> {
    if (!(await this.repository.visitorOwnsMessage(bot, messageId, body.visitorId))) {
      throw notFound('Message');
    }
    const message = await this.conversations.setFeedback(bot.workspaceId, messageId, body.feedback);
    return { messageId: message.id, feedback: message.feedback };
  }
}
