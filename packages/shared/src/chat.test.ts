import { describe, expect, it } from 'vitest';

import {
  CHAT_MESSAGE_MAX_LENGTH,
  ChatErrorEventSchema,
  ChatMessageSchema,
  normalizeChatMessage,
  PlaygroundChatRequestSchema,
} from './chat';

describe('normalizeChatMessage', () => {
  it('strips control characters, normalises line breaks and trims', () => {
    expect(normalizeChatMessage('  How\u0000 much\u0007?\r\nThanks\u009F \t')).toBe(
      'How much?\nThanks',
    );
  });

  it('keeps Arabic text and tabs inside the message', () => {
    expect(normalizeChatMessage('الكشف\tبكام؟')).toBe('الكشف\tبكام؟');
  });
});

describe('ChatMessageSchema', () => {
  it('accepts exactly the maximum length after trimming', () => {
    const message = `  ${'a'.repeat(CHAT_MESSAGE_MAX_LENGTH)}  `;
    expect(ChatMessageSchema.parse(message)).toHaveLength(CHAT_MESSAGE_MAX_LENGTH);
  });

  it.each([
    ['empty', ''],
    ['only whitespace and control characters', ' \u0001\u0002 '],
    ['too long', 'a'.repeat(CHAT_MESSAGE_MAX_LENGTH + 1)],
  ])('rejects a message that is %s', (_label, message) => {
    expect(ChatMessageSchema.safeParse(message).success).toBe(false);
  });
});

describe('PlaygroundChatRequestSchema', () => {
  it('accepts a message with an optional cuid conversation id', () => {
    expect(PlaygroundChatRequestSchema.parse({ message: ' Hi ' })).toEqual({ message: 'Hi' });
    expect(
      PlaygroundChatRequestSchema.parse({
        message: 'Hi',
        conversationId: 'clx0abcdefghijklmnopqrst',
      }).conversationId,
    ).toBe('clx0abcdefghijklmnopqrst');
  });

  it.each(['../etc', 'UPPERCASE_ID_1234567890', 'short'])(
    'rejects conversation id %j',
    (conversationId) => {
      expect(PlaygroundChatRequestSchema.safeParse({ message: 'Hi', conversationId }).success).toBe(
        false,
      );
    },
  );

  it('strips unknown keys such as a client-supplied workspace id', () => {
    expect(PlaygroundChatRequestSchema.parse({ message: 'Hi', workspaceId: 'other' })).toEqual({
      message: 'Hi',
    });
  });
});

describe('ChatErrorEventSchema', () => {
  it('only allows the documented codes', () => {
    expect(ChatErrorEventSchema.safeParse({ code: 'AI_UNAVAILABLE' }).success).toBe(true);
    expect(ChatErrorEventSchema.safeParse({ code: 'STACK_TRACE' }).success).toBe(false);
  });
});
