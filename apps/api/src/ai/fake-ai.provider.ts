import { EMBEDDING_DIMENSIONS, type EmbeddingProvider } from './embedding-provider';

const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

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
 */
export class FakeAiProvider implements EmbeddingProvider {
  readonly dimensions = EMBEDDING_DIMENSIONS;

  embed(texts: readonly string[]): Promise<number[][]> {
    return Promise.resolve(texts.map((text) => this.embedOne(text)));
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
