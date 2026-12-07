import { describe, expect, it } from 'vitest';

import { StatsOverviewQuerySchema, StatsOverviewSchema } from './stats';

describe('StatsOverviewQuerySchema', () => {
  it('defaults to 7 days and accepts 30d', () => {
    expect(StatsOverviewQuerySchema.parse({}).range).toBe('7d');
    expect(StatsOverviewQuerySchema.parse({ range: '30d' }).range).toBe('30d');
  });

  it('rejects other ranges', () => {
    expect(StatsOverviewQuerySchema.safeParse({ range: '1y' }).success).toBe(false);
  });
});

describe('StatsOverviewSchema', () => {
  const valid = {
    conversations: { value: 3, changePct: null },
    messagesAnswered: { value: 2, fromDocumentsPct: 100 },
    unanswered: { value: 1, withLead: 1 },
    documents: { value: 1, chunks: 4 },
    topQuestions: [{ text: 'الكشف بكام؟', count: 2, language: 'AR' }],
    attention: [{ conversationId: 'c1', question: 'Q', hasLead: true }],
  };

  it('accepts the documented payload', () => {
    expect(StatsOverviewSchema.parse(valid)).toEqual(valid);
  });

  it('rejects a percentage above 100', () => {
    const bad = { ...valid, messagesAnswered: { value: 2, fromDocumentsPct: 101 } };
    expect(StatsOverviewSchema.safeParse(bad).success).toBe(false);
  });
});
