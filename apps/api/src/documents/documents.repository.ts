import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { type DocumentStatus, type DocumentType, Prisma } from '../generated/prisma/client';

/** Every column the API exposes. `content` is deliberately absent: it never leaves the server. */
const SELECT = {
  id: true,
  name: true,
  type: true,
  status: true,
  sizeBytes: true,
  chunkCount: true,
  error: true,
  createdAt: true,
} satisfies Prisma.DocumentSelect;

export type DocumentRecord = Prisma.DocumentGetPayload<{ select: typeof SELECT }>;

/** A document ready to be stored (name not yet de-duplicated). */
export interface NewDocument {
  name: string;
  type: DocumentType;
  status: DocumentStatus;
  content: string;
  sizeBytes: number;
  error: string | null;
}

/**
 * Database access for documents (module pattern: the only layer that touches Prisma). Every
 * method takes the tenant's `workspaceId` and filters by it.
 */
@Injectable()
export class DocumentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  count(workspaceId: string): Promise<number> {
    return this.prisma.document.count({ where: { workspaceId } });
  }

  /** Newest first; ties (one upload batch) broken by id so the order is stable. */
  list(workspaceId: string, status?: DocumentStatus): Promise<DocumentRecord[]> {
    return this.prisma.document.findMany({
      where: { workspaceId, ...(status ? { status } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: SELECT,
    });
  }

  /**
   * Inserts `drafts` unless the workspace would then hold more than `limit` documents.
   *
   * Threat: two uploads racing past a count-then-insert check and exceeding the quota. A
   * transaction-scoped advisory lock per workspace serialises concurrent uploads of the same
   * workspace (other workspaces are not blocked), so the count and the insert see the same state.
   * Names are resolved inside the lock too, so concurrent `faq.txt` uploads get distinct names.
   *
   * @param resolveNames maps the workspace's existing names to the final names of `drafts`.
   * @returns the created documents in `drafts` order, or `null` when the limit would be exceeded.
   */
  createWithinLimit(
    workspaceId: string,
    drafts: readonly NewDocument[],
    limit: number,
    resolveNames: (existingNames: string[]) => string[],
  ): Promise<DocumentRecord[] | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`documents:${workspaceId}`}))`;
      const existing = await tx.document.findMany({
        where: { workspaceId },
        select: { name: true },
      });
      if (existing.length + drafts.length > limit) {
        return null;
      }
      const names = resolveNames(existing.map(({ name }) => name));
      return tx.document.createManyAndReturn({
        data: drafts.map((draft, index) => ({
          ...draft,
          name: names.at(index) ?? draft.name,
          workspaceId,
        })),
        select: SELECT,
      });
    });
  }

  /** Marks documents of this workspace as failed (e.g. the ingestion job could not be queued). */
  async markFailed(workspaceId: string, ids: string[], error: string): Promise<void> {
    await this.prisma.document.updateMany({
      where: { workspaceId, id: { in: ids } },
      data: { status: 'FAILED', error },
    });
  }

  /**
   * Deletes a document (its chunks go with it: `onDelete: Cascade`), only if it belongs to the
   * workspace.
   *
   * Threat: acting on another tenant's document by guessing an id. Ownership is part of the
   * delete's own `WHERE`, so there is no find-then-check window to race.
   *
   * @returns false when no such document exists in this workspace.
   */
  async delete(workspaceId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.document.deleteMany({ where: { id, workspaceId } });
    return count > 0;
  }

  /**
   * Flips a document back to `PROCESSING` (clearing its error) unless it already is, in a single
   * conditional update. The old chunks stay until the new ones replace them, so the bot keeps
   * answering from the previous version while re-indexing runs.
   *
   * @returns `started` when this call moved it to `PROCESSING`, `busy` when it already was,
   * `missing` when it is not in this workspace.
   */
  async startReindex(workspaceId: string, id: string): Promise<'started' | 'busy' | 'missing'> {
    const { count } = await this.prisma.document.updateMany({
      where: { id, workspaceId, status: { not: 'PROCESSING' } },
      data: { status: 'PROCESSING', error: null },
    });
    if (count > 0) {
      return 'started';
    }
    const exists = await this.prisma.document.findFirst({
      where: { id, workspaceId },
      select: { id: true },
    });
    return exists ? 'busy' : 'missing';
  }

  /**
   * Flips every `READY` document of the workspace to `PROCESSING` in one statement, so they are
   * chunked and embedded again (e.g. after a chunker change). `FAILED` documents are left for
   * the owner to retry one by one; `PROCESSING` ones are already on their way.
   *
   * @returns the documents this call moved to `PROCESSING`.
   */
  startReindexReady(workspaceId: string): Promise<DocumentRecord[]> {
    return this.prisma.document.updateManyAndReturn({
      where: { workspaceId, status: 'READY' },
      data: { status: 'PROCESSING', error: null },
      select: SELECT,
    });
  }

  /** The document as the API exposes it, or `null` outside this workspace. */
  find(workspaceId: string, id: string): Promise<DocumentRecord | null> {
    return this.prisma.document.findFirst({ where: { id, workspaceId }, select: SELECT });
  }
}
