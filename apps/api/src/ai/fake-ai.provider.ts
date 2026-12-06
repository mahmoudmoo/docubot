import {
  EMBEDDING_DIMENSIONS,
  EmbeddingError,
  type EmbeddingProvider,
  type EmbedOptions,
} from './embedding-provider';
import { type AnswerLanguage, detectLanguage } from './language';

import type { AnswerRequest, LlmProvider } from './llm-provider';

/**
 * Test hook: a text containing this marker makes the fake provider fail like a provider that
 * rejects the request (not retryable), so tests and E2E can force the FAILED path. The fake
 * provider never runs in production (the API refuses to boot with it there).
 */
export const FAKE_EMBEDDING_FAILURE_MARKER = '[fake-ai:fail-embedding]';

const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

/** Fixed copy of the fake answers, per language. */
const ANSWER_COPY: Record<AnswerLanguage, { source: (name: string) => string; notFound: string }> =
  {
    en: {
      source: (name) => `According to ${name}:`,
      notFound: "I couldn't find that in the clinic's documents.",
    },
    ar: {
      source: (name) => `حسب ${name}:`,
      notFound: 'معلش، مش لاقي الإجابة دي في مستندات العيادة.',
    },
  };

/** 32-bit FNV-1a: tiny, fast and stable across runs and platforms. */
function fnv1a(text: string): number {
  let hash = 0x81_1c_9d_c5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01_00_01_93);
  }
  return hash >>> 0;
}

/**
 * Deterministic, offline stand-in for the real AI provider (Engineering Standards §7:
 * tests never call the real AI API).
 *
 * Embeddings use the "hashing trick": each lower-cased word is hashed to one dimension with
 * a ± sign, and the vector is L2-normalised. Texts that share words therefore get a higher
 * cosine similarity, which is enough for retrieval tests to be meaningful and repeatable.
 *
 * Answers quote the top retrieved chunk behind a short "According to <document>" line in the
 * question's language, and are streamed word by word like a real model, without any delay.
 */
export class FakeAiProvider implements EmbeddingProvider, LlmProvider {
  readonly name = 'fake';
  readonly dimensions = EMBEDDING_DIMENSIONS;

  embed(texts: readonly string[], options: EmbedOptions = {}): Promise<number[][]> {
    if (options.signal?.aborted === true) {
      return Promise.reject(options.signal.reason as Error);
    }
    if (texts.some((text) => text.includes(FAKE_EMBEDDING_FAILURE_MARKER))) {
      return Promise.reject(new EmbeddingError('Fake provider: forced failure', false));
    }
    return Promise.resolve(texts.map((text) => this.embedOne(text)));
  }

  async *streamAnswer(request: AnswerRequest): AsyncGenerator<string> {
    const copy = ANSWER_COPY[request.language ?? detectLanguage(request.question)];
    const top = request.context[0];
    const answer = top ? `${copy.source(top.documentName)} ${top.content}` : copy.notFound;

    const words = answer.trim().split(/\s+/);
    for (const [i, word] of words.entries()) {
      // Yielding to the event loop keeps the stream truly asynchronous, like a network-backed provider.
      await Promise.resolve();
      yield i < words.length - 1 ? `${word} ` : word;
    }
  }

  private embedOne(text: string): number[] {
    const weights = new Map<number, number>();
    for (const [token] of text.toLowerCase().matchAll(TOKEN_PATTERN)) {
      const hash = fnv1a(token);
      const dimension = hash % this.dimensions;
      weights.set(dimension, (weights.get(dimension) ?? 0) + (hash >>> 31 === 1 ? -1 : 1));
    }

    const norm = Math.hypot(...weights.values());
    if (norm === 0) {
      // A zero vector has no cosine similarity (division by zero → NaN in pgvector);
      // text without words gets a fixed unit vector instead.
      return Array.from({ length: this.dimensions }, (_, i) => (i === 0 ? 1 : 0));
    }
    return Array.from({ length: this.dimensions }, (_, i) => (weights.get(i) ?? 0) / norm);
  }
}
