import { Inject, Injectable, Logger, type OnModuleDestroy, Optional } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';

import type { JobOptions, JobQueue, QueuedJob } from './job-queue';

/** A job as pg-boss `fetch({ includeMetadata: true })` returns it (the fields used here). */
export interface PgBossJob {
  id: string;
  data: unknown;
  retryCount: number;
  retryLimit: number;
}

/** The attempt to settle; pg-boss ignores it if the job was retried in the meantime. */
interface JobAttempt {
  id: string;
  retryCount: number;
}

/** The slice of pg-boss this adapter uses. */
export interface PgBossClient {
  start: () => Promise<unknown>;
  createQueue: (name: string) => Promise<void>;
  send: (name: string, data: object, options?: JobOptions) => Promise<string | null>;
  fetch: (
    name: string,
    options: { batchSize: number; includeMetadata: true },
  ) => Promise<PgBossJob[]>;
  complete: (name: string, job: JobAttempt) => Promise<unknown>;
  fail: (name: string, job: JobAttempt, data: object) => Promise<unknown>;
  supervise: (name: string) => Promise<void>;
  stop: (options: { graceful: boolean; wait: boolean }) => Promise<void>;
  on: (event: 'error', listener: (error: Error) => void) => unknown;
}

export type PgBossFactory = (connectionString: string) => Promise<PgBossClient>;

/** DI token to replace pg-boss (unit tests). */
export const PG_BOSS_FACTORY = Symbol('PG_BOSS_FACTORY');

/**
 * pg-boss without background timers: no supervisor, no cron, no `work()` pollers, a
 * two-connection pool. The API runs as serverless instances that may freeze between requests, so
 * jobs are pulled with `fetch()` on demand and maintenance runs through explicit `supervise()`
 * calls (see IngestionWorker). `start()` creates/migrates the `pgboss` schema on first use.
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

  async send(
    name: string,
    data: Record<string, unknown>,
    options?: JobOptions,
  ): Promise<string | null> {
    const boss = await this.queue(name);
    return options ? boss.send(name, data, options) : boss.send(name, data);
  }

  async fetch<T>(name: string, batchSize: number): Promise<QueuedJob<T>[]> {
    const boss = await this.queue(name);
    const jobs = await boss.fetch(name, { batchSize, includeMetadata: true });
    return jobs.map(({ id, data, retryCount, retryLimit }) => ({
      id,
      data: data as T,
      retryCount,
      retryLimit,
    }));
  }

  async complete(name: string, job: QueuedJob): Promise<void> {
    const boss = await this.queue(name);
    await boss.complete(name, { id: job.id, retryCount: job.retryCount });
  }

  async fail(name: string, job: QueuedJob, reason: Record<string, unknown>): Promise<void> {
    const boss = await this.queue(name);
    await boss.fail(name, { id: job.id, retryCount: job.retryCount }, reason);
  }

  async maintain(name: string): Promise<void> {
    const boss = await this.queue(name);
    await boss.supervise(name);
  }

  async onModuleDestroy(): Promise<void> {
    const boss = await this.boss?.catch(() => null);
    await boss?.stop({ graceful: false, wait: true });
  }

  /** The started instance, with `name` created (idempotent in pg-boss; once per instance). */
  private async queue(name: string): Promise<PgBossClient> {
    const boss = await this.started();
    if (!this.queues.has(name)) {
      await boss.createQueue(name);
      this.queues.add(name);
    }
    return boss;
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
