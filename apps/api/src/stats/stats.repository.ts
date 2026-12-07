import { Injectable } from '@nestjs/common';

import { ATTENTION_LIMIT } from '@docubot/shared';

import { PrismaService } from '../database/prisma.service';

import type { Language } from '../generated/prisma/client';

export interface ConversationAggregates {
  /** Conversations started in the current window. */
  current: number;
  /** Conversations started in the window right before it. */
  previous: number;
  unanswered: number;
  unansweredWithLead: number;
}

export interface AnswerAggregates {
  answered: number;
  /** Answers that cite at least one document. */
  fromDocuments: number;
}

export interface QuestionRow {
  content: string;
  language: Language | null;
}

export interface AttentionRow {
  conversationId: string;
  question: string;
  hasLead: boolean;
}

/**
 * Upper bound of the visitor messages read to rank "Top questions". Grouping happens in
 * `normalizeQuestion` (one source of truth, unit-tested) rather than in SQL, so the read is
 * capped to keep the response time flat for very busy workspaces; the newest messages win.
 */
export const TOP_QUESTION_SCAN_LIMIT = 5_000;

/**
 * Aggregate reads for the dashboard overview (module pattern: the only layer that touches
 * Prisma). Every query filters by `workspaceId` first, so it can use the
 * `(workspaceId, createdAt)` indexes and never sees another tenant's rows.
 */
@Injectable()
export class StatsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** One scan with `FILTER` counters instead of four separate `COUNT` queries. */
  async conversationAggregates(
    workspaceId: string,
    since: Date,
    previousSince: Date,
  ): Promise<ConversationAggregates> {
    const [row] = await this.prisma.$queryRaw<
      {
        current: bigint;
        previous: bigint;
        unanswered: bigint;
        withLead: bigint;
      }[]
    >`
      SELECT
        COUNT(*) FILTER (WHERE "createdAt" >= ${since}) AS "current",
        COUNT(*) FILTER (WHERE "createdAt" < ${since}) AS "previous",
        COUNT(*) FILTER (WHERE "createdAt" >= ${since} AND "status" = 'UNANSWERED') AS "unanswered",
        COUNT(*) FILTER (
          WHERE "createdAt" >= ${since} AND "status" = 'UNANSWERED' AND "leadEmail" IS NOT NULL
        ) AS "withLead"
      FROM "Conversation"
      WHERE "workspaceId" = ${workspaceId} AND "createdAt" >= ${previousSince}`;
    return {
      current: Number(row?.current ?? 0),
      previous: Number(row?.previous ?? 0),
      unanswered: Number(row?.unanswered ?? 0),
      unansweredWithLead: Number(row?.withLead ?? 0),
    };
  }

  /** Bot answers in the window (fallbacks excluded) and how many of them cite a document. */
  async answerAggregates(workspaceId: string, since: Date): Promise<AnswerAggregates> {
    const [row] = await this.prisma.$queryRaw<{ answered: bigint; fromDocuments: bigint }[]>`
      SELECT
        COUNT(*) AS "answered",
        COUNT(*) FILTER (WHERE jsonb_array_length("sources") > 0) AS "fromDocuments"
      FROM "Message"
      WHERE "workspaceId" = ${workspaceId}
        AND "role" = 'ASSISTANT' AND "fallback" = false AND "createdAt" >= ${since}`;
    return {
      answered: Number(row?.answered ?? 0),
      fromDocuments: Number(row?.fromDocuments ?? 0),
    };
  }

  /** Indexed documents (status READY) and their chunks; independent of the range. */
  async documentTotals(workspaceId: string): Promise<{ documents: number; chunks: number }> {
    const totals = await this.prisma.document.aggregate({
      where: { workspaceId, status: 'READY' },
      _count: { _all: true },
      _sum: { chunkCount: true },
    });
    return { documents: totals._count._all, chunks: totals._sum.chunkCount ?? 0 };
  }

  /** The newest visitor messages of the window, newest first (see TOP_QUESTION_SCAN_LIMIT). */
  visitorQuestions(workspaceId: string, since: Date): Promise<QuestionRow[]> {
    return this.prisma.message.findMany({
      where: { workspaceId, role: 'USER', createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: TOP_QUESTION_SCAN_LIMIT,
      select: { content: true, language: true },
    });
  }

  /** The latest unanswered conversations of the window with their first visitor question. */
  async attention(workspaceId: string, since: Date): Promise<AttentionRow[]> {
    const rows = await this.prisma.conversation.findMany({
      where: { workspaceId, status: 'UNANSWERED', createdAt: { gte: since } },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      take: ATTENTION_LIMIT,
      select: {
        id: true,
        leadEmail: true,
        messages: {
          where: { role: 'USER' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 1,
          select: { content: true },
        },
      },
    });
    return rows.map((row) => ({
      conversationId: row.id,
      question: row.messages[0]?.content ?? '',
      hasLead: row.leadEmail !== null,
    }));
  }
}
