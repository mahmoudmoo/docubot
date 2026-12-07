import { z } from 'zod';

/** Reporting windows of the dashboard overview. */
export const StatsRangeSchema = z.enum(['7d', '30d']);
export type StatsRange = z.infer<typeof StatsRangeSchema>;

/** Days covered by each range; the previous period of the same length is the comparison. */
export const STATS_RANGE_DAYS: Readonly<Record<StatsRange, number>> = { '7d': 7, '30d': 30 };

/** Number of questions listed under "Top questions". */
export const TOP_QUESTIONS_LIMIT = 5;
/** Number of unanswered questions listed under "Needs your attention". */
export const ATTENTION_LIMIT = 3;

/** Query of `GET /stats/overview`. */
export const StatsOverviewQuerySchema = z.object({
  range: StatsRangeSchema.default('7d'),
});
export type StatsOverviewQuery = z.infer<typeof StatsOverviewQuerySchema>;

const count = z.number().int().nonnegative();

export const StatsOverviewSchema = z.object({
  conversations: z.object({
    value: count,
    /** Change vs the previous period, in whole percent; `null` when the previous one is 0. */
    changePct: z.number().int().nullable(),
  }),
  messagesAnswered: z.object({
    value: count,
    /** Share (0-100) of the answers that cite at least one document. */
    fromDocumentsPct: z.number().int().min(0).max(100),
  }),
  unanswered: z.object({ value: count, withLead: count }),
  documents: z.object({ value: count, chunks: count }),
  topQuestions: z.array(
    z.object({
      text: z.string(),
      count: z.number().int().positive(),
      language: z.enum(['AR', 'EN']),
    }),
  ),
  attention: z.array(
    z.object({
      conversationId: z.string().min(1),
      question: z.string(),
      hasLead: z.boolean(),
    }),
  ),
});
export type StatsOverview = z.infer<typeof StatsOverviewSchema>;
