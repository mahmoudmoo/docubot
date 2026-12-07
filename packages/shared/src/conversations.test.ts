import { describe, expect, it } from 'vitest';

import {
  CONVERSATIONS_DEFAULT_LIMIT,
  ConversationCountsSchema,
  ListConversationsQuerySchema,
  MessageFeedbackRequestSchema,
} from './conversations';

describe('ListConversationsQuerySchema', () => {
  it('defaults to all conversations, 20 per page', () => {
    expect(ListConversationsQuerySchema.parse({})).toEqual({
      filter: 'all',
      limit: CONVERSATIONS_DEFAULT_LIMIT,
    });
  });

  it('coerces the limit from the query string and rejects out-of-range values', () => {
    expect(ListConversationsQuerySchema.parse({ limit: '5', filter: 'negative' })).toMatchObject({
      limit: 5,
      filter: 'negative',
    });
    expect(ListConversationsQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(ListConversationsQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    expect(ListConversationsQuerySchema.safeParse({ filter: 'bogus' }).success).toBe(false);
  });
});

describe('MessageFeedbackRequestSchema', () => {
  it.each(['UP', 'DOWN', 'NONE'])('accepts %s', (feedback) => {
    expect(MessageFeedbackRequestSchema.safeParse({ feedback }).success).toBe(true);
  });

  it('rejects unknown values and extra keys', () => {
    expect(MessageFeedbackRequestSchema.safeParse({ feedback: 'MEH' }).success).toBe(false);
    expect(MessageFeedbackRequestSchema.safeParse({ feedback: 'UP', role: 'x' }).success).toBe(
      false,
    );
  });
});

describe('ConversationCountsSchema', () => {
  it('accepts non-negative integer counts and rejects the rest', () => {
    expect(ConversationCountsSchema.safeParse({ all: 3, unanswered: 1, negative: 0 }).success).toBe(
      true,
    );
    expect(
      ConversationCountsSchema.safeParse({ all: -1, unanswered: 0, negative: 0 }).success,
    ).toBe(false);
    expect(
      ConversationCountsSchema.safeParse({ all: 1.5, unanswered: 0, negative: 0 }).success,
    ).toBe(false);
  });
});
