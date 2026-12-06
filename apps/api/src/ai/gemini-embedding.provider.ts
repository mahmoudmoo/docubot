import { setTimeout as sleepFor } from 'node:timers/promises';

import { Logger } from '@nestjs/common';
import { z } from 'zod';

import {
  EMBEDDING_DIMENSIONS,
  EmbeddingError,
  type EmbeddingProvider,
  type EmbeddingTask,
  type EmbedOptions,
} from './embedding-provider';

/**
 * The only host the API sends AI traffic to (Standards §10: outbound calls only to the Gemini
 * API). Fixed in code, not configurable, so a bad env value cannot redirect the key elsewhere.
 */
export const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

/** Gemini accepts at most 100 texts per `batchEmbedContents` request. */
export const GEMINI_MAX_BATCH = 100;
/** Attempts per batch (1 + 3 retries) on 429 / 5xx / network errors / timeouts. */
export const GEMINI_MAX_ATTEMPTS = 4;
/** Per-request timeout. */
export const GEMINI_TIMEOUT_MS = 20_000;
const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 30_000;

const taskType = (task: EmbeddingTask): string =>
  task === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT';

/**
 * The parts of a fetch response this provider reads. Declared structurally instead of using the
 * global `Response` type, which Vercel's build-time TypeScript step resolves to an empty
 * declaration (it failed the preview build).
 */
export interface FetchResponse {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  body: { cancel: () => Promise<void> } | null;
  json: () => Promise<unknown>;
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<FetchResponse>;

// The assertion is a no-op locally but needed where the global `Response` type is empty (see above).
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
const globalFetch: FetchLike = (url, init) => fetch(url, init) as Promise<FetchResponse>;

const BatchResponseSchema = z.object({
  embeddings: z.array(z.object({ values: z.array(z.number()) })),
});

export interface GeminiEmbeddingOptions {
  apiKey: string;
  /** e.g. `gemini-embedding-001` (env `GEMINI_EMBEDDING_MODEL`). */
  model: string;
  /** Injected in unit tests; the global `fetch` otherwise. */
  fetch?: FetchLike;
  /** Injected in unit tests so backoff does not really wait. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Jitter source, injected in unit tests. */
  random?: () => number;
}

const defaultSleep = async (ms: number, signal?: AbortSignal): Promise<void> => {
  await sleepFor(ms, undefined, signal ? { signal } : undefined);
};

/** Scales a vector to unit length. Gemini only normalises full-size (3072-dim) embeddings. */
function normalize(values: number[]): number[] {
  const norm = Math.hypot(...values);
  return norm === 0 ? values : values.map((value) => value / norm);
}

/** Seconds from a `Retry-After` header, if it holds a plain number. */
function retryAfterMs(response: FetchResponse): number | null {
  const header = response.headers.get('retry-after');
  const seconds = header === null ? Number.NaN : Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

/**
 * Embeddings from the Gemini API (REST `batchEmbedContents`), 768 dimensions to match
 * `Chunk.embedding vector(768)`.
 *
 * Free-tier quotas answer 429 quickly, so each batch is retried with exponential backoff and
 * jitter (honouring `Retry-After`) before giving up; the ingestion job then has its own,
 * slower retries on top. Security: the API key travels only in the `x-goog-api-key` header —
 * never in the URL, an error message or a log line, because URLs and errors end up in logs.
 */
export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'gemini';
  readonly dimensions = EMBEDDING_DIMENSIONS;
  private readonly logger = new Logger(GeminiEmbeddingProvider.name);
  private readonly fetch: FetchLike;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly random: () => number;

  constructor(private readonly options: GeminiEmbeddingOptions) {
    this.fetch = options.fetch ?? globalFetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
  }

  async embed(texts: readonly string[], options: EmbedOptions = {}): Promise<number[][]> {
    const task = options.task ?? 'document';
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += GEMINI_MAX_BATCH) {
      const batch = texts.slice(start, start + GEMINI_MAX_BATCH);
      vectors.push(...(await this.embedBatch(batch, task, options.signal)));
    }
    return vectors;
  }

  private async embedBatch(
    texts: readonly string[],
    task: EmbeddingTask,
    signal: AbortSignal | undefined,
  ): Promise<number[][]> {
    let lastError: EmbeddingError | undefined;
    for (let attempt = 1; attempt <= GEMINI_MAX_ATTEMPTS; attempt++) {
      signal?.throwIfAborted();
      let response: FetchResponse;
      try {
        response = await this.request(texts, task, signal);
      } catch (error) {
        if (signal?.aborted === true) {
          throw signal.reason;
        }
        // DOMException (TimeoutError) is not always an `Error` instance across realms.
        const timedOut = (error as { name?: unknown } | null)?.name === 'TimeoutError';
        lastError = new EmbeddingError(
          timedOut ? 'Gemini request timed out' : 'Gemini request failed (network)',
          true,
          { cause: error },
        );
        await this.backoff(attempt, null, signal, lastError);
        continue;
      }
      if (response.ok) {
        return this.parse(response, texts.length);
      }
      const retryable = response.status === 429 || response.status >= 500;
      lastError = new EmbeddingError(
        `Gemini embedding request failed with HTTP ${response.status}`,
        retryable,
      );
      // Drain the body so the connection can be reused; its content is not logged.
      await response.body?.cancel().catch(() => undefined);
      if (!retryable) {
        throw lastError;
      }
      await this.backoff(attempt, retryAfterMs(response), signal, lastError);
    }
    throw new EmbeddingError(
      `Gemini embedding failed after ${GEMINI_MAX_ATTEMPTS} attempts`,
      true,
      { cause: lastError },
    );
  }

  private request(
    texts: readonly string[],
    task: EmbeddingTask,
    signal: AbortSignal | undefined,
  ): Promise<FetchResponse> {
    const model = `models/${this.options.model}`;
    const timeout = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
    return this.fetch(`${GEMINI_API_BASE_URL}/${model}:batchEmbedContents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.options.apiKey },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model,
          content: { parts: [{ text }] },
          taskType: taskType(task),
          outputDimensionality: this.dimensions,
        })),
      }),
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
  }

  private async parse(response: FetchResponse, expected: number): Promise<number[][]> {
    const parsed = BatchResponseSchema.safeParse(await response.json().catch(() => null));
    const embeddings = parsed.success ? parsed.data.embeddings : [];
    const valid =
      embeddings.length === expected &&
      embeddings.every(
        ({ values }) =>
          values.length === this.dimensions && values.every((value) => Number.isFinite(value)),
      );
    if (!valid) {
      throw new EmbeddingError('Gemini returned an unexpected embedding response', false);
    }
    return embeddings.map(({ values }) => normalize(values));
  }

  /** Waits before the next attempt; nothing to wait for after the last one. */
  private async backoff(
    attempt: number,
    retryAfter: number | null,
    signal: AbortSignal | undefined,
    error: EmbeddingError,
  ): Promise<void> {
    if (attempt >= GEMINI_MAX_ATTEMPTS) {
      return;
    }
    const exponential = BASE_DELAY_MS * 2 ** (attempt - 1);
    const delay = Math.min(MAX_DELAY_MS, retryAfter ?? exponential + this.random() * BASE_DELAY_MS);
    this.logger.warn(
      { provider: this.name, model: this.options.model, attempt, delayMs: Math.round(delay) },
      `${error.message}; retrying`,
    );
    await this.sleep(delay, signal);
  }
}
