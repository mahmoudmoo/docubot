import { Inject, Injectable, Logger, type OnModuleDestroy, Optional } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';

import type { JobQueue } from './job-queue';

/** The slice of pg-boss this adapter uses. */
export interface PgBossClient {
  start: () => Promise<unknown>;
  createQueue: (name: string) => Promise<void>;
  send: (name: string, data: object) => Promise<string | null>;
  stop: (options: { graceful: boolean; wait: boolean }) => Promise<void>;
  on: (event: 'error', listener: (error: Error) => void) => unknown;
}

export type PgBossFactory = (connectionString: string) => Promise<PgBossClient>;

/** DI token to replace pg-boss (unit tests). */
export const PG_BOSS_FACTORY = Symbol('PG_BOSS_FACTORY');

/**
 * Publisher-only pg-boss: no supervisor, no cron, a two-connection pool. The API runs as
 * serverless instances that may freeze between requests, so this instance never runs workers or
 * timers; it only inserts jobs. `start()` creates/migrates the `pgboss` schema on first use.
 */
export const createPgBoss: PgBossFactory = async (connectionString) => {
  // pg-boss is ESM-only; a dynamic import loads it from this CommonJS module.
  const { PgBoss } = await import('pg-boss');
  return new PgBoss({
    connectionString,
    max: 2,
    supervise: false,
    schedule: false,
    migrate: true,
    application_name: 'docubot-api-publisher',
  });
};

/**
 * {@link JobQueue} on pg-boss (Postgres-backed, Standards §2), started lazily on the first job so
 * requests that never enqueue (and cold starts) don't pay for it.
 */
@Injectable()
export class PgBossJobQueue implements JobQueue, OnModuleDestroy {
  private readonly logger = new Logger(PgBossJobQueue.name);
  private boss: Promise<PgBossClient> | null = null;
  private readonly queues = new Set<string>();

  constructor(
    private readonly config: AppConfigService,
    @Optional()
    @Inject(PG_BOSS_FACTORY)
    private readonly factory: PgBossFactory = createPgBoss,
  ) {}

  async send(name: string, data: Record<string, unknown>): Promise<string | null> {
    const boss = await this.started();
    if (!this.queues.has(name)) {
      // Idempotent in pg-boss; done once per instance and queue.
      await boss.createQueue(name);
      this.queues.add(name);
    }
    return boss.send(name, data);
  }

  async onModuleDestroy(): Promise<void> {
    const boss = await this.boss?.catch(() => null);
    await boss?.stop({ graceful: false, wait: true });
  }

  private started(): Promise<PgBossClient> {
    this.boss ??= this.start().catch((error: unknown) => {
      // Let the next job retry instead of caching the failure for the instance's lifetime.
      this.boss = null;
      throw error;
    });
    return this.boss;
  }

  private async start(): Promise<PgBossClient> {
    const boss = await this.factory(this.config.get('DATABASE_URL'));
    // pg-boss is an EventEmitter: an unhandled 'error' event would crash the process.
    boss.on('error', (error) => {
      this.logger.error({ err: error }, 'pg-boss error');
    });
    await boss.start();
    return boss;
  }
}
