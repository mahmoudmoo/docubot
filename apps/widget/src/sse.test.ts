import { describe, expect, it } from 'vitest';

import { SseParser } from './sse';

describe('SseParser', () => {
  it('parses events split across chunks and skips heartbeats', () => {
    const parser = new SseParser();
    expect(parser.push('event: meta\ndata: {"conversationId":"c1",')).toEqual([]);
    expect(
      parser.push('"language":"ar"}\n\n: ping\n\nevent: token\r\ndata: {"text":"Hi"}\r\n\r\n'),
    ).toEqual([
      { event: 'meta', data: { conversationId: 'c1', language: 'ar' } },
      { event: 'token', data: { text: 'Hi' } },
    ]);
  });

  it('skips blocks without a name, without data or with invalid JSON', () => {
    const parser = new SseParser();
    expect(parser.push('data: {}\n\nevent: token\n\nevent: token\ndata: {oops\n\n')).toEqual([]);
  });
});
