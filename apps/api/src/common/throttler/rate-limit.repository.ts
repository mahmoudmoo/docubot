import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';

export interface RateLimitWindow {
  hits: number;
  expiresAt: Date;
}

/** Fixed-window rate-limit counters in Postgres (`RateLimitBucket`). */
@Injectable()
export class RateLimitRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Counts one hit for `key` and returns the window it landed in. A single upsert statement, so
   * concurrent requests on different serverless instances can never lose an increment; an
   * expired window restarts at 1.
   */
  async hit(key: string, ttlMs: number): Promise<RateLimitWindow> {
    const rows = await this.prisma.$queryRaw<RateLimitWindow[]>`
      INSERT INTO "RateLimitBucket" ("key", "hits", "expiresAt")
      VALUES (${key}, 1, now() + ${ttlMs} * interval '1 millisecond')
      ON CONFLICT ("key") DO UPDATE SET
        "hits" = CASE WHEN "RateLimitBucket"."expiresAt" <= now() THEN 1
                      ELSE "RateLimitBucket"."hits" + 1 END,
        "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= now() THEN EXCLUDED."expiresAt"
                           ELSE "RateLimitBucket"."expiresAt" END
      RETURNING "hits", "expiresAt"`;
    const [row] = rows;
    if (!row) {
      throw new Error('Rate-limit upsert returned no row');
    }
    return row;
  }

  /** Deletes windows that expired before `before`, so the table does not grow without bound. */
  async deleteExpired(before: Date): Promise<number> {
    const { count } = await this.prisma.rateLimitBucket.deleteMany({
      where: { expiresAt: { lt: before } },
    });
    return count;
  }
}
