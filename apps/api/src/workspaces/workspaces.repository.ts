import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

const SELECT = {
  id: true,
  name: true,
  website: true,
  defaultLanguage: true,
  fallbackMode: true,
  onboardingStep: true,
  onboardingCompletedAt: true,
} satisfies Prisma.WorkspaceSelect;

/** A workspace as stored, without `ownerId` (internal) or timestamps nobody needs. */
export type WorkspaceRecord = Prisma.WorkspaceGetPayload<{ select: typeof SELECT }>;

/** Fields a user may change through `PATCH /workspace`. */
export type WorkspaceChanges = Pick<
  Prisma.WorkspaceUpdateInput,
  'name' | 'website' | 'defaultLanguage' | 'fallbackMode'
>;

/** Queue name of the document ingestion jobs (see IngestionPublisher). */
const INGEST_JOB_NAME = 'ingest-document';

/** Database access for workspaces (module pattern: the only layer that touches Prisma). */
@Injectable()
export class WorkspacesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<WorkspaceRecord | null> {
    return this.prisma.workspace.findUnique({ where: { id }, select: SELECT });
  }

  /** Applies already-validated changes; `null` when the workspace does not exist. */
  async update(id: string, changes: WorkspaceChanges): Promise<WorkspaceRecord | null> {
    try {
      return await this.prisma.workspace.update({ where: { id }, data: changes, select: SELECT });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Permanently removes a tenant in ONE transaction: its pending ingestion jobs, then the owner,
   * whose deletion cascades (foreign keys) to the workspace, bot, documents, chunks,
   * conversations, messages and refresh tokens. All or nothing: a failure half way must never
   * leave a workspace without its owner or orphaned rows behind.
   *
   * Jobs go first because they carry only a document id: once the documents are gone nothing
   * could tell which jobs were theirs. The `pgboss` schema is created lazily on the first
   * enqueue, so it may not exist yet.
   *
   * @returns whether the owner/workspace pair existed.
   */
  async deleteWithOwner(workspaceId: string, ownerId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { present: boolean }[]
      >`SELECT to_regclass('pgboss.job') IS NOT NULL AS present`;
      if (rows[0]?.present === true) {
        await tx.$executeRaw`
          DELETE FROM pgboss.job
          WHERE name = ${INGEST_JOB_NAME}
            AND data->>'documentId' IN (SELECT id FROM "Document" WHERE "workspaceId" = ${workspaceId})`;
      }
      const { count } = await tx.user.deleteMany({
        where: { id: ownerId, workspace: { is: { id: workspaceId } } },
      });
      return count === 1;
    });
  }

  /**
   * Moves the wizard from `from` to `to` only if it is still on `from`.
   * The guard makes the transition atomic: two concurrent requests that both validated against
   * the same current step cannot both win, so the step can never skip ahead.
   *
   * @returns whether this call performed the move.
   */
  async moveStep(id: string, from: number, to: number): Promise<boolean> {
    const { count } = await this.prisma.workspace.updateMany({
      where: { id, onboardingStep: from },
      data: { onboardingStep: to },
    });
    return count === 1;
  }

  /** Stamps completion once; later calls change nothing (keeps the original timestamp). */
  async markCompleted(id: string, at: Date): Promise<void> {
    await this.prisma.workspace.updateMany({
      where: { id, onboardingCompletedAt: null },
      data: { onboardingCompletedAt: at },
    });
  }
}
