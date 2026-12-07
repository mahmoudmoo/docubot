import { describe, expect, it } from 'vitest';

import {
  WidgetChatRequestSchema,
  WidgetConfigSchema,
  WidgetFeedbackRequestSchema,
  WidgetLeadRequestSchema,
  WidgetLeadResponseSchema,
} from './widget';

const VISITOR = '0b6f0a7e-3f1c-4c8e-9a51-2c1d8f0e4b7a';

describe('WidgetChatRequestSchema', () => {
  it('accepts a visitor, an optional conversation and a normalised message', () => {
    const parsed = WidgetChatRequestSchema.parse({
      visitorId: VISITOR,
      conversationId: 'c'.repeat(24),
      message: '  الكشف بكام؟ ',
    });
    expect(parsed).toEqual({
      visitorId: VISITOR,
      conversationId: 'c'.repeat(24),
      message: 'الكشف بكام؟',
    });
  });

  it.each([
    ['a non-UUID visitor', { visitorId: 'visitor-1', message: 'hi' }],
    ['a malformed conversation id', { visitorId: VISITOR, conversationId: 'X;', message: 'hi' }],
    ['an empty message', { visitorId: VISITOR, message: '   ' }],
    ['a message over 1 000 characters', { visitorId: VISITOR, message: 'a'.repeat(1001) }],
  ])('rejects %s', (_label, body) => {
    expect(WidgetChatRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('WidgetFeedbackRequestSchema', () => {
  it('accepts UP, DOWN and NONE only', () => {
    expect(WidgetFeedbackRequestSchema.parse({ visitorId: VISITOR, feedback: 'UP' })).toEqual({
      visitorId: VISITOR,
      feedback: 'UP',
    });
    expect(
      WidgetFeedbackRequestSchema.safeParse({ visitorId: VISITOR, feedback: 'up' }).success,
    ).toBe(false);
  });
});

describe('WidgetConfigSchema', () => {
  const config = {
    name: 'Smile Assistant',
    businessName: 'Smile Care',
    welcomeMessage: 'Hi!',
    color: '#4F46E5',
    suggestedQuestions: ['الكشف بكام؟'],
    language: 'auto',
  };

  it('accepts the public bot fields', () => {
    expect(WidgetConfigSchema.parse(config)).toEqual(config);
  });

  it('rejects any extra field, so internals cannot slip into the public payload', () => {
    expect(WidgetConfigSchema.safeParse({ ...config, allowedDomains: ['x.com'] }).success).toBe(
      false,
    );
    expect(WidgetConfigSchema.safeParse({ ...config, workspaceId: 'ws_1' }).success).toBe(false);
  });
});

describe('WidgetLeadRequestSchema', () => {
  it('trims and lower-cases the email', () => {
    expect(
      WidgetLeadRequestSchema.parse({ visitorId: VISITOR, email: '  Visitor@Example.COM ' }),
    ).toEqual({ visitorId: VISITOR, email: 'visitor@example.com' });
  });

  it.each([
    ['no @', 'visitor.example.com'],
    ['no domain', 'visitor@'],
    ['spaces inside', 'vis itor@example.com'],
    ['an empty string', '   '],
    ['an address over 254 characters', `${'a'.repeat(64)}@${'b'.repeat(186)}.com`],
  ])('rejects %s', (_label, email) => {
    expect(WidgetLeadRequestSchema.safeParse({ visitorId: VISITOR, email }).success).toBe(false);
  });

  it('rejects a non-UUID visitor', () => {
    expect(
      WidgetLeadRequestSchema.safeParse({ visitorId: 'x', email: 'a@example.com' }).success,
    ).toBe(false);
  });
});

describe('WidgetLeadResponseSchema', () => {
  it('never carries the email back', () => {
    expect(
      WidgetLeadResponseSchema.safeParse({ conversationId: 'c1', saved: true, email: 'a@b.co' })
        .success,
    ).toBe(false);
  });
});
