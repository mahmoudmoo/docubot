import { Injectable } from '@nestjs/common';

import {
  STATS_RANGE_DAYS,
  type StatsOverview,
  type StatsRange,
  TOP_QUESTIONS_LIMIT,
  detectLanguage,
} from '@docubot/shared';

import { normalizeQuestion } from './normalize-question';
import { type QuestionRow, StatsRepository } from './stats.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Change vs the previous period in whole percent, or `null` when there is nothing to compare
 * with (dividing by zero would invent an "infinite" growth).
 */
export function changePct(current: number, previous: number): number | null {
  return previous === 0 ? null : Math.round(((current - previous) / previous) * 100);
}

/** Share of `part` in `whole`, in whole percent (0 when `whole` is 0). */
export function percentOf(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

interface QuestionGroup {
  /** The newest spelling in the group: what the owner reads. */
  text: string;
  language: 'AR' | 'EN';
  count: number;
}

/** Groups visitor messages (newest first) by normalised form and ranks the biggest groups. */
export function rankQuestions(rows: readonly QuestionRow[], limit: number): QuestionGroup[] {
  const groups = new Map<string, QuestionGroup>();
  for (const row of rows) {
    const key = normalizeQuestion(row.content);
    if (key === '') continue;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
      continue;
    }
    const language = row.language ?? (detectLanguage(row.content) === 'ar' ? 'AR' : 'EN');
    groups.set(key, { text: row.content.trim(), language, count: 1 });
  }
  // `Map` keeps insertion order (newest first) and `sort` is stable, so ties favour the newest.
  return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

/**
 * The dashboard overview of one workspace. The workspace id comes from the authenticated
 * principal only (Standards §10). Each metric is a single SQL round trip, run in parallel.
 */
@Injectable()
export class StatsService {
  constructor(private readonly stats: StatsRepository) {}

  async overview(
    workspaceId: string,
    range: StatsRange,
    now: Date = new Date(),
  ): Promise<StatsOverview> {
    const days = range === '30d' ? STATS_RANGE_DAYS['30d'] : STATS_RANGE_DAYS['7d'];
    const windowMs = days * DAY_MS;
    const since = new Date(now.getTime() - windowMs);
    const previousSince = new Date(since.getTime() - windowMs);

    const [conversations, answers, documents, questions, attention] = await Promise.all([
      this.stats.conversationAggregates(workspaceId, since, previousSince),
      this.stats.answerAggregates(workspaceId, since),
      this.stats.documentTotals(workspaceId),
      this.stats.visitorQuestions(workspaceId, since),
      this.stats.attention(workspaceId, since),
    ]);

    return {
      conversations: {
        value: conversations.current,
        changePct: changePct(conversations.current, conversations.previous),
      },
      messagesAnswered: {
        value: answers.answered,
        fromDocumentsPct: percentOf(answers.fromDocuments, answers.answered),
      },
      unanswered: {
        value: conversations.unanswered,
        withLead: conversations.unansweredWithLead,
      },
      documents: { value: documents.documents, chunks: documents.chunks },
      topQuestions: rankQuestions(questions, TOP_QUESTIONS_LIMIT),
      attention,
    };
  }
}
