import { EventEmitter } from 'node:events';

import { Logger } from '@nestjs/common';

import { type ChatEvent } from '@docubot/shared';

import {
  SSE_HEADERS,
  SSE_HEARTBEAT,
  SSE_HEARTBEAT_MS,
  serializeSseEvent,
  type SseResponse,
  writeSse,
} from './sse';

class FakeResponse extends EventEmitter implements SseResponse {
  status = 0;
  headers: Record<string, string> = {};
  chunks: string[] = [];
  writableEnded = false;
  flushed = false;

  writeHead(status: number, headers: Record<string, string>): this {
    this.status = status;
    this.headers = headers;
    return this;
  }

  flushHeaders(): void {
    this.flushed = true;
  }

  write(chunk: string): boolean {
    this.chunks.push(chunk);
    return true;
  }

  end(): this {
    this.writableEnded = true;
    return this;
  }

  /** The client going away: Node emits `close` before the response has ended. */
  disconnect(): void {
    this.emit('close');
  }
}

async function* fromArray(events: ChatEvent[]): AsyncGenerator<ChatEvent> {
  for (const event of events) {
    await Promise.resolve();
    yield event;
  }
}

describe('serializeSseEvent', () => {
  it('writes the event name and its JSON data on one line, ended by a blank line', () => {
    const text = 'سطر\nجديد "x"';
    const wire = serializeSseEvent({ event: 'token', data: { text } });
    expect(wire).toBe(`event: token\ndata: ${JSON.stringify({ text })}\n\n`);
    // The newline inside the text is JSON-escaped, so the data stays on one line.
    expect(wire.split('\n')).toHaveLength(4);
    expect(serializeSseEvent({ event: 'sources', data: [] })).toBe('event: sources\ndata: []\n\n');
  });
});

describe('writeSse', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('sends streaming headers first, then every event in order, then ends', async () => {
    const res = new FakeResponse();
    const events: ChatEvent[] = [
      { event: 'meta', data: { conversationId: 'c1', language: 'en' } },
      { event: 'token', data: { text: 'Hi' } },
      { event: 'done', data: { messageId: 'm1', fallback: false, askEmail: false } },
    ];

    await writeSse(res, fromArray(events), { abort: new AbortController() });

    expect(res.status).toBe(200);
    expect(res.headers).toEqual(SSE_HEADERS);
    expect(res.headers['Cache-Control']).toContain('no-transform');
    expect(res.flushed).toBe(true);
    expect(res.chunks).toEqual(events.map(serializeSseEvent));
    expect(res.writableEnded).toBe(true);
    expect(res.listenerCount('close')).toBe(0);
  });

  it('sends a heartbeat comment every 15 s while the stream is open', async () => {
    jest.useFakeTimers();
    const res = new FakeResponse();
    let release: () => void = () => undefined;
    const slow = (async function* (): AsyncGenerator<ChatEvent> {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      yield { event: 'token', data: { text: 'late' } };
    })();

    const done = writeSse(res, slow, { abort: new AbortController() });
    jest.advanceTimersByTime(SSE_HEARTBEAT_MS * 2);
    release();
    await done;
    jest.advanceTimersByTime(SSE_HEARTBEAT_MS * 2);

    expect(res.chunks.filter((chunk) => chunk === SSE_HEARTBEAT)).toHaveLength(2);
    expect(res.chunks.at(-1)).toBe('event: token\ndata: {"text":"late"}\n\n');
  });

  it('aborts the producer when the client disconnects and stops writing', async () => {
    const res = new FakeResponse();
    const abort = new AbortController();
    const producer = (async function* (): AsyncGenerator<ChatEvent> {
      await Promise.resolve();
      yield { event: 'token', data: { text: 'one' } };
      res.disconnect();
      yield { event: 'token', data: { text: 'two' } };
      throw new Error('should not be pulled');
    })();

    await writeSse(res, producer, { abort });

    expect(abort.signal.aborted).toBe(true);
    expect(res.chunks).toEqual(['event: token\ndata: {"text":"one"}\n\n']);
  });

  it('ignores close after a normal end', async () => {
    const res = new FakeResponse();
    const abort = new AbortController();

    await writeSse(res, fromArray([]), { abort });
    res.disconnect();

    expect(abort.signal.aborted).toBe(false);
  });

  it('ends an unexpected failure with a generic error event and logs it', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const res = new FakeResponse();
    const failing = (async function* (): AsyncGenerator<ChatEvent> {
      await Promise.resolve();
      yield* [];
      throw new Error('database down');
    })();

    await writeSse(res, failing, { abort: new AbortController() });

    expect(res.chunks).toEqual(['event: error\ndata: {"code":"AI_UNAVAILABLE"}\n\n']);
    expect(error).toHaveBeenCalled();
    expect(res.writableEnded).toBe(true);
  });

  it('writes nothing more when the failure is the abort itself', async () => {
    const res = new FakeResponse();
    const abort = new AbortController();
    const failing = (async function* (): AsyncGenerator<ChatEvent> {
      await Promise.resolve();
      res.disconnect();
      yield* [];
      throw new Error('aborted');
    })();

    await writeSse(res, failing, { abort });

    expect(res.chunks).toEqual([]);
  });
});
