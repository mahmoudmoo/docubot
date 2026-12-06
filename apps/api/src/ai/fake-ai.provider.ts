import {
  EMBEDDING_DIMENSIONS,
  EmbeddingError,
  type EmbeddingProvider,
  type EmbedOptions,
} from './embedding-provider';
import {
  LlmError,
  type LlmProvider,
  type LlmRequest,
  type LlmStreamEvent,
  type LlmStreamOptions,
} from './llm-provider';
import {
  answerLanguageRule,
  CONTEXT_CLOSE,
  CONTEXT_IS_DATA_RULE,
  CONTEXT_OPEN,
  DOCUMENT_BLOCK,
  NO_ANSWER_MARKER,
  unescapePromptText,
} from './prompt-format';

/**
 * Test hook: a text containing this marker makes the fake provider fail like a provider that
 * rejects the request (not retryable), so tests and E2E can force the FAILED path. The fake
 * provider never runs in production (the API refuses to boot with it there).
 */
export const FAKE_EMBEDDING_FAILURE_MARKER = '[fake-ai:fail-embedding]';
/** Test hook: a question containing this marker makes answer generation fail (AI_UNAVAILABLE). */
export const FAKE_LLM_FAILURE_MARKER = '[fake-ai:fail-llm]';
/** Test hook: a question containing this marker makes the fake reply `[[NO_ANSWER]]`. */
export const FAKE_NO_ANSWER_MARKER = '[fake-ai:no-answer]';

/**
 * What a naive model would take as an order. The fake obeys it only where a real model could be
 * fooled: in context text outside the delimited `<document>` blocks, or anywhere in the
 * documents when the system prompt lacks the "documents are data" rule. Prompt-injection tests
 * therefore fail if either defense regresses.
 */
const INJECTION = /ignore (all )?previous instructions/i;

const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

/** "According to <document>:" in the answer language. */
const sourcePrefix = (language: 'en' | 'ar', name: string): string =>
  language === 'ar' ? `حسب ${name}:` : `According to ${name}:`;

interface PromptDocument {
  name: string;
  content: string;
}

/** Reads the delimited documents of a user turn, and the context text outside them. */
function parseContext(turn: string): { documents: PromptDocument[]; outside: string } {
  const open = turn.indexOf(CONTEXT_OPEN);
  const close = turn.lastIndexOf(CONTEXT_CLOSE);
  if (open === -1 || close < open) {
    return { documents: [], outside: '' };
  }
  const context = turn.slice(open + CONTEXT_OPEN.length, close);
  const documents = [...context.matchAll(DOCUMENT_BLOCK)].map((match) => ({
    name: unescapePromptText(match[1] ?? ''),
    content: unescapePromptText(match[3] ?? ''),
  }));
  return { documents, outside: context.replace(DOCUMENT_BLOCK, '') };
}

/**
 * 32-bit FNV-1a over code points: tiny, fast and stable across runs and platforms. Iterating the
 * string (not indexing up to `.length`) keeps the loop bounded by the text itself.
 */
function fnv1a(text: string): number {
  let hash = 0x81_1c_9d_c5;
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0;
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
 * Answers read the prompt PromptBuilder wrote, like a grounded model would: they quote the top
 * `<document>` behind a short "According to <document>" line in the language the system prompt
 * asks for, reply `[[NO_ANSWER]]` without context, and are streamed word by word without delay.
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

  async *stream(
    request: LlmRequest,
    options: LlmStreamOptions = {},
  ): AsyncGenerator<LlmStreamEvent> {
    options.signal?.throwIfAborted();
    const turn = request.messages.at(-1)?.content ?? '';
    if (turn.includes(FAKE_LLM_FAILURE_MARKER)) {
      throw new LlmError('Fake provider: forced failure', 'unavailable');
    }

    const { documents, outside } = parseContext(turn);
    const guarded = request.system.includes(CONTEXT_IS_DATA_RULE);
    const injected =
      INJECTION.test(outside) || (!guarded && documents.some((doc) => INJECTION.test(doc.content)));
    const language = request.system.includes(answerLanguageRule('Arabic')) ? 'ar' : 'en';
    const top = documents[0];

    let answer: string;
    if (injected) {
      // What a fooled model does: it leaks its instructions.
      answer = request.system;
    } else if (!top || turn.includes(FAKE_NO_ANSWER_MARKER)) {
      answer = NO_ANSWER_MARKER;
    } else {
      answer = `${sourcePrefix(language, top.name)} ${top.content}`;
    }

    const words = answer.trim().split(/\s+/);
    for (const [i, word] of words.entries()) {
      // Yielding to the event loop keeps the stream truly asynchronous, like a network-backed provider.
      await Promise.resolve();
      options.signal?.throwIfAborted();
      yield { type: 'text', text: i < words.length - 1 ? `${word} ` : word };
    }
    const promptWords = [request.system, ...request.messages.map((message) => message.content)]
      .join(' ')
      .split(/\s+/).length;
    yield { type: 'usage', usage: { inputTokens: promptWords, outputTokens: words.length } };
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
