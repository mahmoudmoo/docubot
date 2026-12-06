import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { VectorRepository } from '../database/vector.repository';
import { Prisma } from '../generated/prisma/client';

const SELECT = {
  id: true,
  workspaceId: true,
  type: true,
  status: true,
  content: true,
} satisfies Prisma.DocumentSelect;

export type IngestionDocument = Prisma.DocumentGetPayload<{ select: typeof SELECT }>;

/** A chunk with its embedding, ready to be stored for a document. */
export interface EmbeddedChunk {
  index: number;
  content: string;
  tokenCount: number;
  embedding: readonly number[];
}

/** The tenant-identifying part of a document every write is scoped by. */
export type DocumentRef = Pick<IngestionDocument, 'id' | 'workspaceId'>;

/**
 * Database access for the ingestion job (module pattern: the only layer that touches Prisma).
 *
 * Tenant scoping: the job payload carries only a document id (never a workspace id or text a
 * job could be forged with). The document row is loaded by that id, and every write is then
 * filtered by both the id and the row's own `workspaceId`, and every chunk is stored under that
 * workspace, so chunks can never land in another tenant's knowledge base.
 */
@Injectable()
export class IngestionRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vectors: VectorRepository,
  ) {}

  findDocument(documentId: string): Promise<IngestionDocument | null> {
    return this.prisma.document.findUnique({ where: { id: documentId }, select: SELECT });
  }

  /**
   * Replaces the document's chunks and marks it `READY`, all in one transaction, so a re-run
   * (retry, re-index) never leaves duplicate or half-written chunks behind.
   *
   * The status update runs first and only matches a document that is still `PROCESSING`: if it
   * was deleted or already finished by a concurrent run, nothing is written.
   *
   * @returns false when the document is no longer `PROCESSING` (nothing changed).
   */
  replaceChunks(document: DocumentRef, chunks: readonly EmbeddedChunk[]): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.document.updateMany({
        where: { id: document.id, workspaceId: document.workspaceId, status: 'PROCESSING' },
        data: { status: 'READY', chunkCount: chunks.length, error: null },
      });
      if (count === 0) {
        return false;
      }
      await tx.chunk.deleteMany({
        where: { documentId: document.id, workspaceId: document.workspaceId },
      });
      await this.vectors.insertChunks(
        chunks.map((chunk) => ({
          ...chunk,
          documentId: document.id,
          workspaceId: document.workspaceId,
        })),
        tx,
      );
      return true;
    });
  }

  /**
   * Marks a still-`PROCESSING` document `FAILED` with a safe error code.
   *
   * @returns false when the document is no longer `PROCESSING`.
   */
  async markFailed(document: DocumentRef, error: string): Promise<boolean> {
    const { count } = await this.prisma.document.updateMany({
      where: { id: document.id, workspaceId: document.workspaceId, status: 'PROCESSING' },
      data: { status: 'FAILED', error },
    });
    return count > 0;
  }

  /**
   * Fails every document (all workspaces) that has been `PROCESSING` since before `before`:
   * its job was lost (e.g. the invocation was killed after the last retry), and without this it
   * would show "Processing" forever.
   *
   * @returns the ids of the documents it failed.
   */
  async failStale(before: Date, error: string): Promise<string[]> {
    const stale = await this.prisma.document.findMany({
      where: { status: 'PROCESSING', updatedAt: { lt: before } },
      select: { id: true },
      take: 100,
    });
    if (stale.length === 0) {
      return [];
    }
    const ids = stale.map(({ id }) => id);
    await this.prisma.document.updateMany({
      where: { id: { in: ids }, status: 'PROCESSING', updatedAt: { lt: before } },
      data: { status: 'FAILED', error },
    });
    return ids;
  }

  /**
   * Whether any document (any workspace) changed since `since` is still waiting for ingestion,
   * i.e. its job is running elsewhere or a retry is scheduled.
   */
  async hasProcessingSince(since: Date): Promise<boolean> {
    const found = await this.prisma.document.findFirst({
      where: { status: 'PROCESSING', updatedAt: { gte: since } },
      select: { id: true },
    });
    return found !== null;
  }
}
