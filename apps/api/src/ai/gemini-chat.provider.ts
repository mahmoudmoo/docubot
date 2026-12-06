import { setTimeout as sleepFor } from 'node:timers/promises';

import { Logger } from '@nestjs/common';
import { z } from 'zod';

import { GEMINI_API_BASE_URL } from './gemini-embedding.provider';
import {
  LlmError,
  type LlmMessage,
  type LlmProvider,
  type LlmRequest,
  type LlmStreamEvent,
  type LlmStreamOptions,
  type LlmUsage,
} from './llm-provider';

/** Low temperature: answers should restate the documents, not be creative. */
export const GEMINI_CHAT_TEMPERATURE = 0.2;
/** Output cap (Standards §10). Includes thinking tokens on thinking models. */
export const GEMINI_CHAT_MAX_OUTPUT_TOKENS = 400;
/** Whole-generation timeout, well inside the 300 s function limit. */
export const GEMINI_CHAT_TIMEOUT_MS = 30_000;
/** 1 try + 1 retry, only before the first token (a started answer cannot be replayed). */
export const GEMINI_CHAT_MAX_ATTEMPTS = 2;
/** Base wait before the retry; a longer `Retry-After` means "rate limited" instead of a retry. */
const RETRY_DELAY_MS = 500;
const MAX_RETRY_AFTER_MS = 2_000;

/** A readable, cancellable response body (Node's `ReadableStream` is both). */
export interface StreamBody extends AsyncIterable<Uint8Array> {
  cancel: () => Promise<void>;
}

/**
 * The parts of a fetch response this provider reads. Declared structurally because Vercel's
 * build-time TypeScript step resolves the global `Response` type to an empty declaration.
 */
export interface StreamingFetchResponse {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  body: StreamBody | null;
}

export type StreamingFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<StreamingFetchResponse>;

/**
 * The global fetch. The assertion is a no-op locally but needed on Vercel, whose TypeScript step
 * resolves the global `Response` type to an empty declaration (see StreamingFetchResponse).
 */
const globalFetch: StreamingFetch = (url, init) =>
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  fetch(url, init) as Promise<StreamingFetchResponse>;

/** One `data:` payload of `streamGenerateContent?alt=sse`. Unknown fields are ignored. */
const StreamChunkSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z
              .array(z.object({ text: z.string().optional(), thought: z.boolean().optional() }))
              .optional(),
          })
          .optional(),
      }),
    )
    .optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
    })
    .optional(),
  error: z.unknown().optional(),
});

export interface GeminiChatOptions {
  apiKey: string;
  /** e.g. `gemini-3.5-flash-lite` (env `GEMINI_CHAT_MODEL`). */
  model: string;
  /** Injected in unit tests; the global `fetch` otherwise. */
  fetch?: StreamingFetch;
  /** Injected in unit tests so the retry does not really wait. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Overridable in unit tests. */
  timeoutMs?: number;
}

const defaultSleep = async (ms: number, signal?: AbortSignal): Promise<void> => {
  await sleepFor(ms, undefined, signal ? { signal } : undefined);
};

/**
 * Gemini wants turns that alternate and start with the user: merge neighbours with the same
 * role (e.g. a question whose answer was never stored) and drop leading model turns.
 */
export function toGeminiContents(
  messages: readonly LlmMessage[],
): { role: 'user' | 'model'; parts: { text: string }[] }[] {
  const contents: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
  for (const message of messages) {
    const role = message.role === 'assistant' ? 'model' : 'user';
    const last = contents.at(-1);
    if (last?.role === role) {
      last.parts.push({ text: message.content });
    } else if (contents.length > 0 || role === 'user') {
      contents.push({ role, parts: [{ text: message.content }] });
    }
  }
  return contents;
}

/**
 * Splits a Server-Sent Events byte stream into the `data` payload of each event. Lines are
 * joined per the SSE spec; comments and other fields are ignored.
 */
export async function* readSseData(body: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  const flush = function* (block: string): Generator<string> {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''));
    if (data.length > 0) {
      yield data.join('\n');
    }
  };
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true });
    let boundary = buffer.search(/\r?\n\r?\n/);
    while (boundary !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary).replace(/^\r?\n\r?\n/, '');
      yield* flush(block);
      boundary = buffer.search(/\r?\n\r?\n/);
    }
  }
  buffer += decoder.decode();
  yield* flush(buffer);
}

/**
 * Streams answers from the Gemini API (REST `streamGenerateContent` with `alt=sse`).
 *
 * Bounded so one question can never hold a serverless function for long: 30 s for the whole
 * generation and a single retry, only before any token was produced (5xx, network error, or a
 * 429 whose `Retry-After` is short). Security: the API key travels only in the
 * `x-goog-api-key` header and never appears in a URL, error message or log line; prompts and
 * answers are never logged either.
 */
export class GeminiChatProvider implements LlmProvider {
  readonly name = 'gemini';
  private readonly logger = new Logger(GeminiChatProvider.name);
  private readonly fetch: StreamingFetch;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(private readonly options: GeminiChatOptions) {
    this.fetch = options.fetch ?? globalFetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.timeoutMs = options.timeoutMs ?? GEMINI_CHAT_TIMEOUT_MS;
  }

  async *stream(
    request: LlmRequest,
    options: LlmStreamOptions = {},
  ): AsyncGenerator<LlmStreamEvent> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
    const fail = (error: unknown): never => {
      if (options.signal?.aborted === true) {
        throw options.signal.reason;
      }
      if (error instanceof LlmError) {
        throw error;
      }
      throw timeout.aborted
        ? new LlmError('Gemini answer timed out', 'unavailable', { cause: error })
        : new LlmError('Gemini answer stream failed', 'unavailable', { cause: error });
    };

    let response: StreamingFetchResponse;
    try {
      response = await this.connect(request, signal);
    } catch (error) {
      return fail(error);
    }

    const body = response.body;
    if (!body) {
      return fail(new LlmError('Gemini returned no body', 'unavailable'));
    }
    let usage: LlmUsage | undefined;
    try {
      for await (const data of readSseData(body)) {
        const parsed = StreamChunkSchema.safeParse(this.parseJson(data));
        if (!parsed.success || parsed.data.error !== undefined) {
          throw new LlmError('Gemini sent an error or malformed chunk', 'unavailable');
        }
        for (const candidate of parsed.data.candidates?.slice(0, 1) ?? []) {
          for (const part of candidate.content?.parts ?? []) {
            // Thought summaries are internal reasoning, never part of the answer.
            if (part.text !== undefined && part.text !== '' && part.thought !== true) {
              yield { type: 'text', text: part.text };
            }
          }
        }
        const meta = parsed.data.usageMetadata;
        if (meta) {
          usage = {
            inputTokens: meta.promptTokenCount ?? 0,
            outputTokens: meta.candidatesTokenCount ?? 0,
          };
        }
      }
    } catch (error) {
      await body.cancel().catch(() => undefined);
      return fail(error);
    }
    if (usage) {
      yield { type: 'usage', usage };
    }
  }

  /** Opens the stream, retrying once on a transient failure. */
  private async connect(request: LlmRequest, signal: AbortSignal): Promise<StreamingFetchResponse> {
    for (let attempt = 1; ; attempt++) {
      const last = attempt >= GEMINI_CHAT_MAX_ATTEMPTS;
      let response: StreamingFetchResponse;
      try {
        response = await this.request(request, signal);
      } catch (error) {
        if (signal.aborted || last) {
          throw error;
        }
        await this.retryAfter(RETRY_DELAY_MS, signal, 'network error');
        continue;
      }
      if (response.ok) {
        return response;
      }
      // Drain the body so the connection can be reused; its content is not logged.
      await response.body?.cancel().catch(() => undefined);
      const status = response.status;
      if (status === 429) {
        const header = Number(response.headers.get('retry-after') ?? Number.NaN);
        const wait = Number.isFinite(header) && header >= 0 ? header * 1000 : RETRY_DELAY_MS;
        if (last || wait > MAX_RETRY_AFTER_MS) {
          throw new LlmError('Gemini rate limit reached', 'rate_limited');
        }
        await this.retryAfter(wait, signal, 'HTTP 429');
        continue;
      }
      if (status >= 500 && !last) {
        await this.retryAfter(RETRY_DELAY_MS, signal, `HTTP ${status}`);
        continue;
      }
      throw new LlmError(`Gemini answer request failed with HTTP ${status}`, 'unavailable');
    }
  }

  private request(request: LlmRequest, signal: AbortSignal): Promise<StreamingFetchResponse> {
    return this.fetch(
      `${GEMINI_API_BASE_URL}/models/${this.options.model}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': this.options.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: toGeminiContents(request.messages),
          generationConfig: {
            temperature: GEMINI_CHAT_TEMPERATURE,
            maxOutputTokens: GEMINI_CHAT_MAX_OUTPUT_TOKENS,
          },
        }),
        signal,
      },
    );
  }

  private async retryAfter(ms: number, signal: AbortSignal, reason: string): Promise<void> {
    this.logger.warn(
      { provider: this.name, model: this.options.model, delayMs: ms },
      `Gemini answer request failed (${reason}); retrying once`,
    );
    await this.sleep(ms, signal);
  }

  private parseJson(data: string): unknown {
    try {
      return JSON.parse(data) as unknown;
    } catch {
      return null;
    }
  }
}
