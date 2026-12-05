import { EMBEDDING_DIMENSIONS } from '../../src/ai/embedding-provider';
import { FakeAiProvider } from '../../src/ai/fake-ai.provider';
import { estimateTokens } from '../../src/database/seed/chunk-text';
import { VectorRepository } from '../../src/database/vector.repository';
import { type Document, type PrismaClient } from '../../src/generated/prisma/client';

/**
 * A unit vector pointing mostly along `axis`, tilted by `tilt` towards axis+1. Lets tests
 * build embeddings with exactly known cosine similarities.
 */
export function unitVector(axis: number, tilt = 0): number[] {
  const next = (axis + 1) % EMBEDDING_DIMENSIONS;
  return Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => {
    if (i === axis) {
      return Math.cos(tilt);
    }
    return i === next ? Math.sin(tilt) : 0;
  });
}

export interface ChunkOverrides {
  index?: number;
  content?: string;
  /** Defaults to the FakeAiProvider embedding of `content`. */
  embedding?: number[];
}

/** Creates a chunk of `document` (same workspace) through VectorRepository; returns its id. */
export async function createChunk(
  prisma: PrismaClient,
  document: Pick<Document, 'id' | 'workspaceId'>,
  overrides: ChunkOverrides = {},
): Promise<string> {
  const content = overrides.content ?? 'We are open Saturday to Thursday.';
  const embedding = overrides.embedding ?? (await new FakeAiProvider().embed([content]))[0] ?? [];
  const [id] = await new VectorRepository(prisma).insertChunks([
    {
      documentId: document.id,
      workspaceId: document.workspaceId,
      index: overrides.index ?? 0,
      content,
      tokenCount: estimateTokens(content),
      embedding,
    },
  ]);
  if (!id) {
    throw new Error('createChunk: insert returned no id');
  }
  return id;
}
