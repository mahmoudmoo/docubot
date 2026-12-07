import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import {
  type ConversationCounts,
  type ConversationDetail,
  type ConversationList,
  type ConversationMessage,
  type ConversationSummary,
  ChatSourceSchema,
  ErrorCode,
  type Feedback,
  type ListConversationsQuery,
} from '@docubot/shared';

import {
  type ConversationRecord,
  ConversationsRepository,
  type MessageRecord,
} from './conversations.repository';
import { decodeCursor, encodeCursor } from './cursor';
import { MessagesRepository } from './messages.repository';

import type { Language } from '../generated/prisma/client';

const toLanguage = (language: Language | null): 'en' | 'ar' | null =>
  language === null ? null : language === 'AR' ? 'ar' : 'en';

function toSummary(record: ConversationRecord): ConversationSummary {
  return {
    id: record.id,
    number: record.number,
    displayNumber: `#${record.number}`,
    firstQuestion: record.firstQuestion,
    language: toLanguage(record.language),
    status: record.status,
    hasNegativeFeedback: record.hasNegativeFeedback,
    source: record.source,
    leadEmail: record.leadEmail,
    lastMessageAt: record.lastMessageAt.toISOString(),
  };
}

function toMessage(record: MessageRecord): ConversationMessage {
  const sources = ChatSourceSchema.array().safeParse(record.sources);
  return {
    id: record.id,
    conversationId: record.conversationId,
    role: record.role,
    content: record.content,
    language: toLanguage(record.language),
    fallback: record.fallback,
    sources: sources.success ? sources.data : [],
    feedback: record.feedback,
    createdAt: record.createdAt.toISOString(),
  };
}

const notFound = (what: string): NotFoundException =>
  new NotFoundException({ code: ErrorCode.NOT_FOUND, message: `${what} not found` });

/**
 * The conversation domain: listing with filters, the full transcript, and answer feedback.
 * The workspace id always comes from the authenticated principal (Standards §10); the public
 * widget feedback endpoint (DOC-17) reuses `setFeedback` after resolving its own tenant.
 * Lead emails are returned only here, to the owning workspace, and never logged.
 */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly conversations: ConversationsRepository,
    private readonly messages: MessagesRepository,
  ) {}

  /** One page, newest activity first. `nextCursor` is `null` on the last page. */
  async list(workspaceId: string, query: ListConversationsQuery): Promise<ConversationList> {
    const cursor = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    // One extra row tells whether another page exists without a second count query.
    const rows = await this.conversations.list(workspaceId, {
      filter: query.filter,
      cursor,
      limit: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toSummary),
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor({ lastMessageAt: last.lastMessageAt, id: last.id })
          : null,
    };
  }

  /** Counts for the dashboard's filter chips. */
  counts(workspaceId: string): Promise<ConversationCounts> {
    return this.conversations.counts(workspaceId);
  }

  async get(workspaceId: string, id: string): Promise<ConversationDetail> {
    const found = await this.conversations.findWithMessages(workspaceId, id);
    if (!found) {
      throw notFound('Conversation');
    }
    return { ...toSummary(found), messages: found.messages.map(toMessage) };
  }

  /**
   * Rates an assistant answer (`NONE` clears the rating). Only answers can be rated, never
   * the visitor's own questions. Setting the same value twice is a no-op, so retries are safe.
   */
  async setFeedback(
    workspaceId: string,
    messageId: string,
    feedback: Feedback,
  ): Promise<ConversationMessage> {
    const ref = await this.messages.findRef(workspaceId, messageId);
    if (!ref) {
      throw notFound('Message');
    }
    if (ref.role !== 'ASSISTANT') {
      throw new BadRequestException({
        code: ErrorCode.BAD_REQUEST,
        message: 'Only assistant answers can be rated',
      });
    }
    return toMessage(await this.messages.setFeedback(workspaceId, ref, feedback));
  }
}
