import { Logger } from '@nestjs/common';

import { type ChatErrorCode, ChatErrorCode as Codes, type ChatEvent } from '@docubot/shared';

/** A comment line every 15 s keeps proxies and load balancers from closing an idle stream. */
export const SSE_HEARTBEAT_MS = 15_000;
export const SSE_HEARTBEAT = ': ping\n\n';

/**
 * Response headers of every chat stream.
 *
 * - `no-transform` stops intermediaries from compressing the stream: compression middleware
 *   (Next.js `compress`, the `compression` package) buffers output and would hold every token
 *   until the end. Both honour `Cache-Control: no-transform`.
 * - `X-Accel-Buffering: no` turns off response buffering in nginx-style proxies.
 * - `no-cache`: an answer is personal and never reused.
 */
export const SSE_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no',
};

/** Formats one event in the `text/event-stream` wire format (JSON data on a single line). */
export function serializeSseEvent(event: ChatEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

/** The parts of a Node/Express response the writer uses. */
export interface SseResponse {
  writeHead(status: number, headers: Record<string, string>): unknown;
  flushHeaders(): void;
  write(chunk: string): boolean;
  end(): unknown;
  on(event: 'close', listener: () => void): unknown;
  off(event: 'close', listener: () => void): unknown;
  readonly writableEnded: boolean;
}

export interface WriteSseOptions {
  /** Aborted when the client goes away, which cancels retrieval and the model call. */
  abort: AbortController;
  heartbeatMs?: number;
}

const logger = new Logger('ChatSse');

/**
 * Streams chat events to the client as Server-Sent Events.
 *
 * Every event is written as soon as it is produced (no batching), so tokens reach the browser
 * while the model is still generating. If the client disconnects, the abort controller fires and
 * the producer stops — no tokens are paid for that nobody will read. An unexpected error ends the
 * stream with a generic `error` event; details stay in the server log.
 */
export async function writeSse(
  res: SseResponse,
  events: AsyncIterable<ChatEvent>,
  options: WriteSseOptions,
): Promise<void> {
  const { abort } = options;
  const onClose = (): void => {
    if (!res.writableEnded) {
      abort.abort(new Error('Client disconnected'));
    }
  };
  res.on('close', onClose);
  res.writeHead(200, { ...SSE_HEADERS });
  res.flushHeaders();
  const heartbeat = setInterval(() => {
    res.write(SSE_HEARTBEAT);
  }, options.heartbeatMs ?? SSE_HEARTBEAT_MS);

  try {
    for await (const event of events) {
      if (abort.signal.aborted) {
        break;
      }
      res.write(serializeSseEvent(event));
    }
  } catch (error) {
    if (!abort.signal.aborted) {
      logger.error({ err: error }, 'Chat stream failed');
      const code: ChatErrorCode = Codes.AI_UNAVAILABLE;
      res.write(serializeSseEvent({ event: 'error', data: { code } }));
    }
  } finally {
    clearInterval(heartbeat);
    res.off('close', onClose);
    if (!res.writableEnded) {
      res.end();
    }
  }
}
