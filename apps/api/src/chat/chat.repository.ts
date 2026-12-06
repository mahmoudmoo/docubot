import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import {
  type ConversationSource,
  type FallbackMode,
  type Language,
  type Prisma,
} from '../generated/prisma/client';

import type { LlmMessage } from '../ai/llm-provider';

/** First conversation number of a workspace (the dashboard shows "#1001"). */
export const FIRST_CONVERSATION_NUMBER = 1001;

export interface BotSettings {
  id: string;
  similarityThreshold: number;
  fallbackMode: FallbackMode;
}

export interface NewQuestion {
  workspaceId: string;
  botId: string;
  /** Existing conversation (already checked to belong to the workspace and bot), or none. */
  conversationId?: string;
  source: ConversationSource;
  visitorId?: string;
  language: Language;
  content: string;
}

export interface NewAnswer {
  workspaceId: string;
  conversationId: string;
  language: Language;
  content: string;
  fallback: boolean;
  sources: Prisma.InputJsonValue;
  retrieval: Prisma.InputJsonValue;
  latencyMs: number;
}

/**
 * Database access for the chat engine (module pattern: the only chat layer that touches
 * Prisma). Every query filters by the tenant's `workspaceId`, so an id from another workspace
 * simply finds nothing.
 */
@Injectable()
export class ChatRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The bot of a workspace with the settings the engine needs, or `null`. */
  async findBot(workspaceId: string, botId?: string): Promise<BotSettings | null> {
    const bot = await this.prisma.bot.findFirst({
      where: { workspaceId, ...(botId === undefined ? {} : { id: botId }) },
      select: {
        id: true,
        similarityThreshold: true,
        workspace: { select: { fallbackMode: true } },
      },
    });
    return bot
      ? {
          id: bot.id,
          similarityThreshold: bot.similarityThreshold,
          fallbackMode: bot.workspace.fallbackMode,
        }
      : null;
  }

  /** Whether the conversation exists in this workspace and belongs to this bot. */
  async conversationExists(
    workspaceId: string,
    botId: string,
    conversationId: string,
  ): Promise<boolean> {
    const found = await this.prisma.conversation.findFirst({
      where: { id: conversationId, workspaceId, botId },
      select: { id: true },
    });
    return found !== null;
  }

  /** The last `limit` messages of a conversation, oldest first. */
  async recentMessages(
    workspaceId: string,
    conversationId: string,
    limit: number,
  ): Promise<LlmMessage[]> {
    const rows = await this.prisma.message.findMany({
      where: { workspaceId, conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { role: true, content: true },
    });
    return rows
      .reverse()
      .map((row) => ({ role: row.role === 'USER' ? 'user' : 'assistant', content: row.content }));
  }

  /** Names of the given documents of the workspace, by id. Deleted documents are absent. */
  async documentNames(workspaceId: string, ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.document.findMany({
      where: { workspaceId, id: { in: [...ids] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /**
   * Stores the visitor's question, creating the conversation when none is given.
   *
   * Conversation numbers are "max + 1" per workspace. A transaction-scoped advisory lock per
   * workspace serialises concurrent first messages, so two new conversations can never take the
   * same number (the unique index would reject the second one).
   */
  recordQuestion(question: NewQuestion): Promise<{ conversationId: string; messageId: string }> {
    return this.prisma.$transaction(async (tx) => {
      let conversationId = question.conversationId;
      const now = new Date();
      if (conversationId === undefined) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`conversations:${question.workspaceId}`}))`;
        const { _max } = await tx.conversation.aggregate({
          where: { workspaceId: question.workspaceId },
          _max: { number: true },
        });
        const created = await tx.conversation.create({
          data: {
            workspaceId: question.workspaceId,
            botId: question.botId,
            number: (_max.number ?? FIRST_CONVERSATION_NUMBER - 1) + 1,
            source: question.source,
            visitorId: question.visitorId ?? null,
            language: question.language,
            lastMessageAt: now,
          },
          select: { id: true },
        });
        conversationId = created.id;
      } else {
        await tx.conversation.update({
          where: { id: conversationId, workspaceId: question.workspaceId },
          data: { lastMessageAt: now },
        });
      }
      const message = await tx.message.create({
        data: {
          conversationId,
          workspaceId: question.workspaceId,
          role: 'USER',
          content: question.content,
          language: question.language,
        },
        select: { id: true },
      });
      return { conversationId, messageId: message.id };
    });
  }

  /**
   * Stores the assistant's answer and updates the conversation. `UNANSWERED` is sticky: one
   * fallback marks the conversation for the owner's review, and later answers do not clear it.
   */
  recordAnswer(answer: NewAnswer): Promise<{ messageId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: {
          conversationId: answer.conversationId,
          workspaceId: answer.workspaceId,
          role: 'ASSISTANT',
          content: answer.content,
          language: answer.language,
          fallback: answer.fallback,
          sources: answer.sources,
          retrieval: answer.retrieval,
          latencyMs: answer.latencyMs,
        },
        select: { id: true },
      });
      await tx.conversation.update({
        where: { id: answer.conversationId, workspaceId: answer.workspaceId },
        data: {
          lastMessageAt: new Date(),
          ...(answer.fallback ? { status: 'UNANSWERED' as const } : {}),
        },
      });
      return { messageId: message.id };
    });
  }
}
