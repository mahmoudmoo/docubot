/** Number of dimensions of every stored embedding (`Chunk.embedding vector(768)`). */
export const EMBEDDING_DIMENSIONS = 768;

/**
 * Turns text into embedding vectors. Implemented by the real Gemini provider and by
 * {@link FakeAiProvider} for tests, local dev and CI, so no test ever calls a paid API.
 */
export interface EmbeddingProvider {
  /** Length of every vector returned by {@link embed}. */
  readonly dimensions: number;
  /** Embeds each text; result[i] belongs to texts[i]. */
  embed(texts: readonly string[]): Promise<number[][]>;
}
