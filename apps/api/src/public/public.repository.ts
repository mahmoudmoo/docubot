import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

import type { DefaultLanguage } from '../generated/prisma/client';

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
