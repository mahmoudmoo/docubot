import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

import type { ConversationStatus, DefaultLanguage, FallbackMode } from '../generated/prisma/client';

/** A visitor's conversation as the lead hand-off sees it. */
export interface LeadTarget {
  id: string;
  status: ConversationStatus;
  fallbackMode: FallbackMode;
}

/** A bot resolved from its public key, with what the widget API needs. Server-side only. */
export interface WidgetBot {
  id: string;
  workspaceId: string;
  name: string;
  welcomeMessage: string;
  color: string;
  suggestedQuestions: string[];
  allowedDomains: string[];
  businessName: string | null;
  defaultLanguage: DefaultLanguage;
  /** Per-bot widget rate-limit overrides; null = the global defaults. */
  widgetVisitorPerMinute: number | null;
  widgetDailyLimit: number | null;
}

/**
 * Database access for the public widget API (module pattern: the only layer of this module that
 * touches Prisma). The tenant always comes from the bot behind the public key; the visitor id
 * narrows conversations and messages further to the visitor who created them.
 */
@Injectable()
export class PublicRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The bot of a public key; `null` for an unknown or rotated-away key. */
  async findBotByPublicKey(publicKey: string): Promise<WidgetBot | null> {
    const bot = await this.prisma.bot.findUnique({
      where: { publicKey },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        welcomeMessage: true,
        color: true,
        suggestedQuestions: true,
        allowedDomains: true,
        widgetVisitorPerMinute: true,
        widgetDailyLimit: true,
        workspace: { select: { name: true, defaultLanguage: true } },
      },
    });
    if (!bot) {
      return null;
    }
    const { workspace, ...rest } = bot;
    return { ...rest, businessName: workspace.name, defaultLanguage: workspace.defaultLanguage };
  }

  /** Whether the visitor started this widget conversation with this bot. */
  async visitorOwnsConversation(
    bot: Pick<WidgetBot, 'id' | 'workspaceId'>,
    conversationId: string,
    visitorId: string,
  ): Promise<boolean> {
    const found = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        workspaceId: bot.workspaceId,
        botId: bot.id,
        source: 'WIDGET',
        visitorId,
      },
      select: { id: true },
    });
    return found !== null;
  }

  /**
   * What the lead hand-off needs to know about a conversation: its status and the workspace's
   * fallback mode. `null` unless the visitor started this widget conversation with this bot.
   */
  async findLeadTarget(
    bot: Pick<WidgetBot, 'id' | 'workspaceId'>,
    conversationId: string,
    visitorId: string,
  ): Promise<LeadTarget | null> {
    const found = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        workspaceId: bot.workspaceId,
        botId: bot.id,
        source: 'WIDGET',
        visitorId,
      },
      select: { id: true, status: true, workspace: { select: { fallbackMode: true } } },
    });
    return found
      ? { id: found.id, status: found.status, fallbackMode: found.workspace.fallbackMode }
      : null;
  }

  /**
   * Stores the visitor's email on the conversation. Setting the same email again is a no-op in
   * effect (idempotent); a new email replaces the old one, so a typo can be corrected.
   */
  async setLeadEmail(
    bot: Pick<WidgetBot, 'workspaceId'>,
    conversationId: string,
    email: string,
  ): Promise<void> {
    await this.prisma.conversation.updateMany({
      where: { id: conversationId, workspaceId: bot.workspaceId },
      data: { leadEmail: email },
    });
  }

  /** Whether the message belongs to a widget conversation of this bot started by the visitor. */
  async visitorOwnsMessage(
    bot: Pick<WidgetBot, 'id' | 'workspaceId'>,
    messageId: string,
    visitorId: string,
  ): Promise<boolean> {
    const found = await this.prisma.message.findFirst({
      where: {
        id: messageId,
        workspaceId: bot.workspaceId,
        conversation: { botId: bot.id, source: 'WIDGET', visitorId },
      },
      select: { id: true },
    });
    return found !== null;
  }
}
