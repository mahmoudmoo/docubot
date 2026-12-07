import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

export interface StoredRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface NewRefreshToken {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent?: string | undefined;
  ip?: string | undefined;
}

const SELECT = {
  id: true,
  userId: true,
  tokenHash: true,
  expiresAt: true,
  revokedAt: true,
} as const;

/** Bounds the free-text columns: they come straight from request headers. */
function toRow(token: NewRefreshToken) {
  return {
    userId: token.userId,
    tokenHash: token.tokenHash,
    expiresAt: token.expiresAt,
    userAgent: token.userAgent?.slice(0, 512) ?? null,
    ip: token.ip?.slice(0, 64) ?? null,
  };
}

/**
 * Persistence for refresh tokens. Only SHA-256 hashes are stored: a database leak must not hand
 * out working sessions.
 */
@Injectable()
export class RefreshTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(token: NewRefreshToken): Promise<StoredRefreshToken> {
    return this.prisma.refreshToken.create({
      data: toRow(token),
      select: SELECT,
    });
  }

  findByHash(tokenHash: string): Promise<StoredRefreshToken | null> {
    return this.prisma.refreshToken.findUnique({ where: { tokenHash }, select: SELECT });
  }

  /**
   * Atomically replaces `oldId` with a new token. The `revokedAt: null` condition makes the
   * revocation a compare-and-set: if two requests race with the same token, exactly one wins and
   * the other gets `null` (and is treated as reuse by the service).
   */
  async rotate(oldId: string, next: NewRefreshToken): Promise<StoredRefreshToken | null> {
    return this.prisma
      .$transaction(async (tx) => {
        const created = await tx.refreshToken.create({
          data: toRow(next),
          select: SELECT,
        });
        const { count } = await tx.refreshToken.updateMany({
          where: { id: oldId, revokedAt: null },
          data: { revokedAt: new Date(), replacedById: created.id },
        });
        if (count !== 1) {
          // Roll back the new token: throwing inside the interactive transaction aborts it.
          throw new LostRotationRaceError();
        }
        return created;
      })
      .catch((error: unknown) => {
        if (error instanceof LostRotationRaceError) {
          return null;
        }
        throw error;
      });
  }

  /** Revokes one token (logout). Already-revoked tokens keep their original timestamp. */
  async revoke(id: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Revokes every live token of a user (reuse detected: assume the whole chain is stolen). */
  async revokeAllForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return count;
  }

  /**
   * Deletes every token of a user (password change). Deleted, not revoked: presenting a
   * revoked token counts as reuse (theft) and would sign out the whole chain, including the
   * device that just changed the password; an unknown token is simply refused.
   */
  async deleteAllForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.refreshToken.deleteMany({ where: { userId } });
    return count;
  }
}

class LostRotationRaceError extends Error {}
