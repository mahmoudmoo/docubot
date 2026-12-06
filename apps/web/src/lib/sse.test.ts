import { describe, expect, it } from 'vitest';

import { sse } from '@/test/msw/chat-handlers';
import type { ChatEvent } from '@docubot/shared';

import { createSseParser, readChatEvents, SseInterruptedError, toChatEvent } from './sse';

const encoder = new TextEncoder();

/** A body that delivers exactly these byte chunks, one per read. */
function bodyOf(chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
}

async function collect(body: ReadableStream<Uint8Array>): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  for await (const event of readChatEvents(body)) events.push(event);
  return events;
}

const done: ChatEvent = {
  event: 'done',
  data: { messageId: 'm1', fallback: false, askEmail: false },
};

describe('createSseParser', () => {
  it('returns an event only once its blank line arrives, even when split mid-line', () => {
    const parser = createSseParser();
    expect(parser.push('event: tok')).toEqual([]);
    expect(parser.push('en\ndata: {"te')).toEqual([]);
    expect(parser.push('xt":"Hi"}\n')).toEqual([]);
    expect(parser.push('\n')).toEqual([{ event: 'token', data: '{"text":"Hi"}' }]);
  });

  it('returns several events from one chunk, in order', () => {
    const parser = createSseParser();
    expect(parser.push('event: a\ndata: 1\n\nevent: b\ndata: 2\n\nevent: c\n')).toEqual([
      { event: 'a', data: '1' },
      { event: 'b', data: '2' },
    ]);
  });

  it('ignores comments (the heartbeat), joins multi-line data and defaults the name', () => {
    const parser = createSseParser();
    expect(parser.push(': ping\n\ndata: line 1\ndata:line 2\nid: 7\nretry\n\n')).toEqual([
      { event: 'message', data: 'line 1\nline 2' },
    ]);
  });

  it('accepts CRLF and CR line ends, also a CRLF split across chunks', () => {
    const parser = createSseParser();
    expect(parser.push('event: a\r\ndata: 1\r')).toEqual([]);
    expect(parser.push('\n\r\nevent: b\rdata: 2\r\r')).toEqual([{ event: 'a', data: '1' }]);
    // The final CR could still be half of a CRLF until the next byte arrives.
    expect(parser.push('event: c')).toEqual([{ event: 'b', data: '2' }]);
  });
});

describe('toChatEvent', () => {
  it('validates known events and drops unknown or malformed ones', () => {
    expect(toChatEvent({ event: 'token', data: '{"text":"x"}' })).toEqual({
      event: 'token',
      data: { text: 'x' },
    });
    expect(toChatEvent({ event: 'token', data: '{"text":1}' })).toBeNull();
    expect(toChatEvent({ event: 'token', data: 'not json' })).toBeNull();
    expect(toChatEvent({ event: 'toString', data: '{}' })).toBeNull();
  });
});

describe('readChatEvents', () => {
  it('yields every event of a stream split at arbitrary byte boundaries', async () => {
    const events: ChatEvent[] = [
      { event: 'meta', data: { conversationId: 'c1', language: 'en' } },
      { event: 'token', data: { text: 'A check-up ' } },
      { event: 'token', data: { text: 'costs 300.' } },
      { event: 'sources', data: [{ documentId: 'd1', documentName: 'prices.pdf', score: 0.9 }] },
      done,
    ];
    const bytes = encoder.encode(`: ping\n\n${sse(...events)}`);
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 7) chunks.push(bytes.slice(i, i + 7));

    await expect(collect(bodyOf(chunks))).resolves.toEqual(events);
  });

  it('keeps Arabic characters intact when their bytes are split across chunks', async () => {
    const text = 'سعر الكشف ٣٠٠ جنيه';
    const bytes = encoder.encode(sse({ event: 'token', data: { text } }, done));
    // Every Arabic letter is two bytes in UTF-8: split inside one of them.
    const cut = bytes.indexOf(0xd8) + 1;

    const events = await collect(bodyOf([bytes.slice(0, cut), bytes.slice(cut)]));

    expect(events[0]).toEqual({ event: 'token', data: { text } });
  });

  it('ends after an error event without complaining', async () => {
    const error: ChatEvent = { event: 'error', data: { code: 'AI_UNAVAILABLE' } };
    await expect(collect(bodyOf([sse(error)]))).resolves.toEqual([error]);
  });

  it('throws SseInterruptedError when the stream ends before done or error', async () => {
    const body = bodyOf([sse({ event: 'token', data: { text: 'half' } })]);
    await expect(collect(body)).rejects.toBeInstanceOf(SseInterruptedError);
  });

  it('dispatches a final event that lacks its trailing blank line', async () => {
    const body = bodyOf([sse(done).trimEnd()]);
    await expect(collect(body)).resolves.toEqual([done]);
  });
});
