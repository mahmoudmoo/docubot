/** Number of dimensions of every stored embedding (`Chunk.embedding vector(768)`). */
export const EMBEDDING_DIMENSIONS = 768;

/**
 * What a text is embedded for. Retrieval models embed stored passages and search questions
 * differently (asymmetric retrieval), so callers say which one they are sending.
 */
export type EmbeddingTask = 'document' | 'query';

export interface EmbedOptions {
  /** Defaults to `document`. */
  task?: EmbeddingTask;
  /** Aborts the remaining work (e.g. the ingestion job ran out of time). */
  signal?: AbortSignal;
}

/**
 * The provider could not embed the texts. `retryable` tells the caller whether trying again
 * later can help (rate limit, outage, timeout) or not (rejected request, bad response).
 */
export class EmbeddingError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'EmbeddingError';
  }
}

/**
 * Turns text into embedding vectors. Implemented by the real Gemini provider and by
 * {@link FakeAiProvider} for tests, local dev and CI, so no test ever calls a paid API.
 */
export interface EmbeddingProvider {
  /** Short provider name for structured logs (`gemini`, `fake`). */
  readonly name: string;
  /** Length of every vector returned by {@link embed}. */
  readonly dimensions: number;
  /**
   * Embeds each text; result[i] belongs to texts[i].
   *
   * @throws EmbeddingError when the provider fails; an `AbortError` when `signal` aborts.
   */
  embed(texts: readonly string[], options?: EmbedOptions): Promise<number[][]>;
}
