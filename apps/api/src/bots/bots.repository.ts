import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

const SELECT = {
  publicKey: true,
  name: true,
  welcomeMessage: true,
  color: true,
  suggestedQuestions: true,
  allowedDomains: true,
  similarityThreshold: true,
} satisfies Prisma.BotSelect;

/** A bot as exposed to the owner (no internal ids or timestamps). */
export type BotRecord = Prisma.BotGetPayload<{ select: typeof SELECT }>;

/** Fields the owner may change through `PATCH /bot`. */
export type BotChanges = Pick<
  Prisma.BotUpdateInput,
  | 'name'
  | 'welcomeMessage'
  | 'color'
  | 'suggestedQuestions'
  | 'allowedDomains'
  | 'similarityThreshold'
>;

/** Database access for bots (module pattern: the only layer that touches Prisma). */
@Injectable()
export class BotsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByWorkspace(workspaceId: string): Promise<BotRecord | null> {
    return this.prisma.bot.findUnique({ where: { workspaceId }, select: SELECT });
  }

  /** Resolves a bot from its public widget key; `null` for an unknown or rotated-away key. */
  findByPublicKey(publicKey: string): Promise<BotRecord | null> {
    return this.prisma.bot.findUnique({ where: { publicKey }, select: SELECT });
  }

  /** Applies already-validated changes; `null` when the workspace has no bot. */
  update(workspaceId: string, changes: BotChanges): Promise<BotRecord | null> {
    return this.guardMissing(
      this.prisma.bot.update({ where: { workspaceId }, data: changes, select: SELECT }),
    );
  }

  /** Replaces the public key; the previous one stops resolving immediately. */
  rotateKey(workspaceId: string, publicKey: string): Promise<BotRecord | null> {
    return this.guardMissing(
      this.prisma.bot.update({ where: { workspaceId }, data: { publicKey }, select: SELECT }),
    );
  }

  private async guardMissing(write: Promise<BotRecord>): Promise<BotRecord | null> {
    try {
      return await write;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return null;
      }
      throw error;
    }
  }
}
