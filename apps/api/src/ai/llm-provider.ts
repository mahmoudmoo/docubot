import type { AnswerLanguage } from './language';

/** One piece of a workspace document returned by vector search, best match first. */
export interface RetrievedChunk {
  /** Extracted document text the answer may quote. */
  content: string;
  /** Name of the source document, used for citations. */
  documentName: string;
  /** Cosine similarity to the question (0–1). */
  similarity: number;
}

export interface AnswerRequest {
  /** The visitor's question, already length-limited by the caller. */
  question: string;
  /** Retrieved context ordered by similarity, highest first. May be empty. */
  context: readonly RetrievedChunk[];
  /** Language to answer in; detected from the question when omitted. */
  language?: AnswerLanguage;
}

/**
 * Generates a grounded answer. Implemented by the real Gemini provider (DOC-11) and by
 * {@link FakeAiProvider} for tests, local dev and CI, so no test ever calls a paid API.
 */
export interface LlmProvider {
  /** Streams the answer as text pieces; joining them gives the full answer. */
  streamAnswer(request: AnswerRequest): AsyncIterable<string>;
}
