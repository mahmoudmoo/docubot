import type { ChatDebugEvent, ChatSource } from '@docubot/shared';

/** Chunks retrieved per question (top-k). */
export const TOP_K = 5;
/** Characters of each chunk shown in the Playground's retrieval panel. */
export const PREVIEW_LENGTH = 160;

/** A retrieved chunk with the name of its document, best match first. */
export interface ScoredChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  content: string;
  /** Cosine similarity, 0–1. */
  score: number;
}

/** A citation as stored on the assistant message (`Message.sources`). */
export interface Citation extends ChatSource {
  /** Best-scoring chunk of the document, for the conversation view. */
  chunkId: string;
}

/** Rounds a similarity for display and storage (4 decimals are plenty for 0–1 scores). */
const round = (score: number): number => Math.round(score * 10_000) / 10_000;

/**
 * Whether the bot may answer: the best match must reach the bot's threshold. Below it, the
 * documents most likely do not cover the question and the model is not asked at all — the
 * cheapest and most reliable hallucination defense.
 */
export function canAnswer(chunks: readonly ScoredChunk[], threshold: number): boolean {
  const best = chunks[0];
  return best !== undefined && best.score >= threshold;
}

/**
 * The documents to cite: distinct documents of the context chunks that reach the threshold,
 * best score first. A document is cited once, with its best chunk's score.
 */
export function citations(chunks: readonly ScoredChunk[], threshold: number): Citation[] {
  const best = new Map<string, ScoredChunk>();
  for (const chunk of chunks) {
    const seen = best.get(chunk.documentId);
    if (chunk.score >= threshold && (!seen || chunk.score > seen.score)) {
      best.set(chunk.documentId, chunk);
    }
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score)
    .map((chunk) => ({
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      chunkId: chunk.chunkId,
      score: round(chunk.score),
    }));
}

/** Top-k details for the Playground (`debug` event): every chunk, also those below threshold. */
export function debugDetails(chunks: readonly ScoredChunk[], threshold: number): ChatDebugEvent {
  return {
    threshold,
    chunks: chunks.map((chunk) => ({
      chunkId: chunk.chunkId,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      score: round(chunk.score),
      preview: chunk.content.slice(0, PREVIEW_LENGTH),
    })),
  };
}

/** What `Message.retrieval` stores: ids and scores only, no document text. */
export function retrievalRecord(
  chunks: readonly ScoredChunk[],
): { chunkId: string; documentId: string; score: number }[] {
  return chunks.map((chunk) => ({
    chunkId: chunk.chunkId,
    documentId: chunk.documentId,
    score: round(chunk.score),
  }));
}
