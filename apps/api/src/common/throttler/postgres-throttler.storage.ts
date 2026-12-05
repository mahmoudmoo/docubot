import { Injectable, Logger } from '@nestjs/common';

import { RateLimitRepository } from './rate-limit.repository';

import type { ThrottlerStorage } from '@nestjs/throttler';

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

/** Share of requests that also sweep expired windows (cheap, and needs no cron). */
const CLEANUP_PROBABILITY = 0.01;

/**
 * `@nestjs/throttler` storage backed by Postgres.
 *
 * Why not the default in-memory storage: the API runs as serverless instances that come and go
 * and run in parallel, so per-instance counters would reset at random and multiply the real
 * limit by the number of instances — brute-force protection that does not protect.
 */
@Injectable()
export class PostgresThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(PostgresThrottlerStorage.name);

  /** Source of randomness for the cleanup sweep; replaced in tests. */
  random: () => number = Math.random;

  constructor(private readonly repository: RateLimitRepository) {}

  async increment(key: string, ttl: number, limit: number): Promise<ThrottlerStorageRecord> {
    const { hits, expiresAt } = await this.repository.hit(key, ttl);
    const secondsLeft = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
    const isBlocked = hits > limit;

    if (this.random() < CLEANUP_PROBABILITY) {
      // Fire-and-forget: a failed sweep must never fail the request it rode on.
      this.repository.deleteExpired(new Date()).catch((error: unknown) => {
        this.logger.warn({ err: error }, 'Rate-limit cleanup failed');
      });
    }

    return {
      totalHits: hits,
      timeToExpire: secondsLeft,
      isBlocked,
      // The window is the block: blocked clients may retry once it expires (Retry-After).
      timeToBlockExpire: isBlocked ? secondsLeft : 0,
    };
  }
}
