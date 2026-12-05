import { Inject, Injectable } from '@nestjs/common';
import { createId } from '@paralleldrive/cuid2';

import { EMBEDDING_DIMENSIONS } from '../ai/embedding-provider';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { PrismaService } from './prisma.service';

/** Upper bound for `k`: retrieval never needs more, and it caps the work one request can cause. */
export const MAX_SEARCH_RESULTS = 50;

export interface NewChunk {
  documentId: string;
  workspaceId: string;
  index: number;
  content: string;
  tokenCount: number;
  embedding: readonly number[];
}

export interface SimilarChunk {
  chunkId: string;
  documentId: string;
  content: string;
  /** Cosine similarity, `1 - cosine_distance` (1 = identical direction). */
  score: number;
}

/** A Prisma client or an interactive-transaction client. */
export type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Serialises an embedding to pgvector's text format (`[0.1,0.2,...]`).
 *
 * @throws RangeError when the vector has the wrong dimension or a non-finite value — pgvector
 * would reject it anyway, but failing here gives a clear error instead of a SQL one.
 */
export function toVectorLiteral(embedding: readonly number[]): string {
  if (embedding.length !== EMBEDDING_DIMENSIONS) {
    throw new RangeError(
      `Embedding must have ${EMBEDDING_DIMENSIONS} dimensions, got ${embedding.length}`,
    );
  }
  if (!embedding.every((value) => Number.isFinite(value))) {
    throw new RangeError('Embedding contains a non-finite value');
  }
  return `[${embedding.join(',')}]`;
}

/**
 * Typed raw SQL for the `Chunk.embedding` vector column, which Prisma's query API cannot
 * read or write.
 */
@Injectable()
export class VectorRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  /**
   * Inserts chunks with their embeddings in one statement.
   *
   * @param db pass a transaction client to insert atomically with other writes.
   * @returns the new chunk ids, in input order.
   */
  async insertChunks(chunks: readonly NewChunk[], db: Db = this.prisma): Promise<string[]> {
    if (chunks.length === 0) {
      return [];
    }
    const ids: string[] = [];
    const rows = chunks.map((chunk) => {
      const id = createId();
      ids.push(id);
      return Prisma.sql`(${id}, ${chunk.documentId}, ${chunk.workspaceId}, ${chunk.index}, ${chunk.content}, ${chunk.tokenCount}, ${toVectorLiteral(chunk.embedding)}::vector, NOW())`;
    });
    await db.$executeRaw`
      INSERT INTO "Chunk" ("id", "documentId", "workspaceId", "index", "content", "tokenCount", "embedding", "updatedAt")
      VALUES ${Prisma.join(rows)}`;
    return ids;
  }

  /**
   * Returns the `k` chunks of one workspace most similar to `embedding`, best first.
   *
   * Security: the `workspaceId` filter is not optional — it is what stops one tenant's bot from
   * answering with another tenant's documents. Callers must pass the workspace of the
   * authenticated user (or of the bot being chatted with), never a value from the request.
   *
   * The HNSW index is approximate and filters *after* the graph scan, so a selective
   * `workspaceId` filter could return fewer than `k` rows. pgvector's iterative scan
   * (`strict_order`) keeps scanning until `k` matching rows are found, in exact score order.
   *
   * @throws RangeError for an empty workspace id, a malformed embedding or `k` outside 1..50.
   */
  async searchSimilar(
    workspaceId: string,
    embedding: readonly number[],
    k: number,
  ): Promise<SimilarChunk[]> {
    if (workspaceId.length === 0) {
      throw new RangeError('workspaceId is required');
    }
    if (!Number.isInteger(k) || k < 1 || k > MAX_SEARCH_RESULTS) {
      throw new RangeError(`k must be an integer between 1 and ${MAX_SEARCH_RESULTS}`);
    }
    const vector = toVectorLiteral(embedding);

    const [, rows] = await this.prisma.$transaction([
      this.prisma.$executeRaw`SET LOCAL hnsw.iterative_scan = strict_order`,
      this.prisma.$queryRaw<SimilarChunk[]>`
        SELECT "id" AS "chunkId", "documentId", "content",
               1 - ("embedding" <=> ${vector}::vector) AS "score"
        FROM "Chunk"
        WHERE "workspaceId" = ${workspaceId}
        ORDER BY "embedding" <=> ${vector}::vector
        LIMIT ${k}`,
    ]);
    return rows;
  }
}
