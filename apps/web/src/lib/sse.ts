import {
  ChatDebugEventSchema,
  ChatDoneEventSchema,
  ChatErrorEventSchema,
  type ChatEvent,
  ChatMetaEventSchema,
  ChatSourcesEventSchema,
  ChatTokenEventSchema,
} from '@docubot/shared';

/** One raw Server-Sent Event: its name (default `message`) and its joined `data` lines. */
export interface RawSseEvent {
  event: string;
  data: string;
}

/**
 * Incremental Server-Sent Events parser (the parts of the WHATWG algorithm the API uses:
 * `event:`, multi-line `data:`, comments, LF / CRLF / CR line ends).
 *
 * `push` accepts any slice of the decoded text — a network chunk may end in the middle of a
 * line or of an event — and returns the events completed by it. We parse ourselves instead of
 * using `EventSource` because the chat is a `POST` with a JSON body and cookies.
 */
export function createSseParser() {
  let buffer = '';
  let eventName = '';
  let dataLines: string[] = [];

  function processLine(line: string, out: RawSseEvent[]) {
    if (line === '') {
      if (dataLines.length > 0) {
        out.push({ event: eventName || 'message', data: dataLines.join('\n') });
      }
      eventName = '';
      dataLines = [];
      return;
    }
    if (line.startsWith(':')) return; // comment, e.g. the `: ping` heartbeat
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value;
    else if (field === 'data') dataLines.push(value);
    // `id` and `retry` are irrelevant for a one-shot POST stream.
  }

  return {
    push(text: string): RawSseEvent[] {
      buffer += text;
      const out: RawSseEvent[] = [];
      for (;;) {
        const match = /\r\n|\r|\n/.exec(buffer);
        if (!match) break;
        // A lone CR at the very end may be the first half of a CRLF split across chunks.
        if (match[0] === '\r' && match.index === buffer.length - 1) break;
        processLine(buffer.slice(0, match.index), out);
        buffer = buffer.slice(match.index + match[0].length);
      }
      return out;
    },
  };
}

/** The stream ended without a `done` or `error` event (connection dropped mid-answer). */
export class SseInterruptedError extends Error {
  constructor() {
    super('The answer stream ended unexpectedly');
    this.name = 'SseInterruptedError';
  }
}

/** Validates a raw event against the shared chat schemas; unknown or malformed events → null. */
export function toChatEvent(raw: RawSseEvent): ChatEvent | null {
  let json: unknown;
  try {
    json = JSON.parse(raw.data);
  } catch {
    return null;
  }
  const parsers = {
    meta: ChatMetaEventSchema,
    debug: ChatDebugEventSchema,
    token: ChatTokenEventSchema,
    sources: ChatSourcesEventSchema,
    done: ChatDoneEventSchema,
    error: ChatErrorEventSchema,
  } as const;
  if (!Object.hasOwn(parsers, raw.event)) return null;
  const parsed = parsers[raw.event as keyof typeof parsers].safeParse(json);
  return parsed.success ? ({ event: raw.event, data: parsed.data } as ChatEvent) : null;
}

/**
 * Reads a chat SSE response body and yields each event as soon as its bytes arrive — no
 * buffering, so the first token renders immediately. Bytes are decoded in streaming mode, so an
 * Arabic character split across two network chunks is not corrupted.
 *
 * @throws SseInterruptedError when the body ends before a `done` or `error` event.
 */
export async function* readChatEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  let finished = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      const text = done ? decoder.decode() + '\n\n' : decoder.decode(value, { stream: true });
      for (const raw of parser.push(text)) {
        const event = toChatEvent(raw);
        if (!event) continue;
        if (event.event === 'done' || event.event === 'error') finished = true;
        yield event;
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
  if (!finished) throw new SseInterruptedError();
}
