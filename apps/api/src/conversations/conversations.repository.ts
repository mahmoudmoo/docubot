import { Injectable } from '@nestjs/common';

import type { ConversationCounts, ConversationFilter } from '@docubot/shared';

import { PrismaService } from '../database/prisma.service';

import type {
  ConversationSource,
  ConversationStatus,
  Feedback,
  Language,
  MessageRole,
  Prisma,
} from '../generated/prisma/client';
import type { ConversationCursor } from './cursor';

export interface ConversationRecord {
  id: string;
  number: number;
  language: Language | null;
  status: ConversationStatus;
  hasNegativeFeedback: boolean;
  source: ConversationSource;
  leadEmail: string | null;
  lastMessageAt: Date;
  /** Content of the visitor's first message ('' if there is none). */
  firstQuestion: string;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  language: Language | null;
  fallback: boolean;
  sources: unknown;
  feedback: Feedback;
  createdAt: Date;
}

export interface ConversationWithMessages extends ConversationRecord {
  messages: MessageRecord[];
}

/** Mutable (not readonly) because Prisma's orderBy type rejects readonly arrays. */
const OLDEST_FIRST: Prisma.MessageOrderByWithRelationInput[] = [
  { createdAt: 'asc' },
  { id: 'asc' },
];

const SUMMARY_FIELDS = {
  id: true,
  number: true,
  language: true,
  status: true,
  hasNegativeFeedback: true,
  source: true,
  leadEmail: true,
  lastMessageAt: true,
} as const;

const SUMMARY_SELECT = {
  ...SUMMARY_FIELDS,
  messages: {
    where: { role: 'USER' as const },
    orderBy: OLDEST_FIRST,
    take: 1,
    select: { content: true },
  },
} as const;

/**
 * Read access to conversations (module pattern: the only layer that touches Prisma). Every
 * query filters by the tenant's `workspaceId`, so a conversation of another workspace is
 * indistinguishable from one that does not exist.
 */
@Injectable()
export class ConversationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * One page of conversations, newest activity first. Fetches `limit` rows after `cursor`;
   * ties on `lastMessageAt` are broken by `id`, so pages never overlap or skip rows.
   */
  async list(
    workspaceId: string,
    options: { filter: ConversationFilter; cursor?: ConversationCursor | undefined; limit: number },
  ): Promise<ConversationRecord[]> {
    const { filter, cursor, limit } = options;
    const rows = await this.prisma.conversation.findMany({
      where: {
        workspaceId,
        ...(filter === 'unanswered' ? { status: 'UNANSWERED' as const } : {}),
        ...(filter === 'negative' ? { hasNegativeFeedback: true } : {}),
        ...(cursor
          ? {
              OR: [
                { lastMessageAt: { lt: cursor.lastMessageAt } },
                { lastMessageAt: cursor.lastMessageAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: SUMMARY_SELECT,
    });
    return rows.map(({ messages, ...row }) => ({
      ...row,
      firstQuestion: messages[0]?.content ?? '',
    }));
  }

  /** Number of conversations behind each filter chip, for the workspace. */
  async counts(workspaceId: string): Promise<ConversationCounts> {
    const [all, unanswered, negative] = await Promise.all([
      this.prisma.conversation.count({ where: { workspaceId } }),
      this.prisma.conversation.count({ where: { workspaceId, status: 'UNANSWERED' } }),
      this.prisma.conversation.count({ where: { workspaceId, hasNegativeFeedback: true } }),
    ]);
    return { all, unanswered, negative };
  }

  /** A conversation of the workspace with all its messages (oldest first), or `null`. */
  async findWithMessages(
    workspaceId: string,
    id: string,
  ): Promise<ConversationWithMessages | null> {
    const row = await this.prisma.conversation.findFirst({
      where: { id, workspaceId },
      select: {
        ...SUMMARY_FIELDS,
        messages: {
          where: { workspaceId },
          orderBy: OLDEST_FIRST,
          select: {
            id: true,
            conversationId: true,
            role: true,
            content: true,
            language: true,
            fallback: true,
            sources: true,
            feedback: true,
            createdAt: true,
          },
        },
      },
    });
    if (!row) {
      return null;
    }
    const { messages, ...conversation } = row;
    const first = messages.find((message) => message.role === 'USER');
    return { ...conversation, firstQuestion: first?.content ?? '', messages };
  }
}
