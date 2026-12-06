import { setTimeout as sleepFor } from 'node:timers/promises';

import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { DocumentErrorCode } from '@docubot/shared';

import { JOB_QUEUE, type JobQueue, type QueuedJob } from '../queue/job-queue';
import { INGEST_DOCUMENT_JOB, IngestDocumentJobSchema } from './ingestion.publisher';
import { IngestionRepository } from './ingestion.repository';
import { IngestionFailure, type IngestOutcome, IngestionService } from './ingestion.service';

const OUTCOME_COUNTER = {
  ready: 'ready',
  failed: 'failed',
  skipped: 'skipped',
} as const satisfies Record<IngestOutcome['status'], keyof DrainResult>;

/** Limits of one drain. Defaults fit a Vercel Function (Hobby, Fluid compute: 300 s max). */
export interface IngestionSettings {
  /** Jobs processed in parallel ("2 workers"). */
  concurrency: number;
  /** Wall-clock budget of one drain; stays under the 300 s function limit. */
  budgetMs: number;
  /** Timeout of one job attempt. A new job only starts if this much budget is left. */
  jobTimeoutMs: number;
  /** While documents are still PROCESSING (retry scheduled), check for due jobs this often. */
  idlePollMs: number;
  /** A document PROCESSING for longer than this has lost its job and is failed with TIMEOUT. */
  staleAfterMs: number;
}

export const DEFAULT_INGESTION_SETTINGS: IngestionSettings = {
  concurrency: 2,
  budgetMs: 270_000,
  jobTimeoutMs: 90_000,
  idlePollMs: 5_000,
  staleAfterMs: 15 * 60_000,
};

/** DI token to override {@link IngestionSettings} (tests). */
export const INGESTION_SETTINGS = Symbol('INGESTION_SETTINGS');

export interface DrainOptions {
  /**
   * Keep polling while documents are still PROCESSING, so retries scheduled with backoff run in
   * this same invocation (used after an upload). Otherwise stop as soon as no job is due.
   */
  waitForRetries?: boolean;
}

export interface DrainResult {
  ready: number;
  failed: number;
  retried: number;
  skipped: number;
  /** Documents failed with TIMEOUT because their job was lost. */
  reaped: number;
}

/**
 * Pulls `ingest-document` jobs from pg-boss and runs them, within a time budget.
 *
 * There is no long-running worker process in production (Vercel Functions), so instead of
 * `boss.work()` the queue is drained on demand by {@link IngestionTrigger} (after an upload,
 * while the dashboard polls a PROCESSING document) and by the daily cron route. pg-boss's
 * `SKIP LOCKED` claims make concurrent drains on several instances safe: each job runs once.
 */
@Injectable()
export class IngestionWorker {
  private readonly logger = new Logger(IngestionWorker.name);
  private readonly settings: IngestionSettings;

  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    private readonly ingestion: IngestionService,
    private readonly repository: IngestionRepository,
    @Optional() @Inject(INGESTION_SETTINGS) settings?: Partial<IngestionSettings>,
  ) {
    this.settings = { ...DEFAULT_INGESTION_SETTINGS, ...settings };
  }

  /** Runs due jobs until none is left or the budget is spent, then fails lost documents. */
  async drain(options: DrainOptions = {}): Promise<DrainResult> {
    const { budgetMs, concurrency, jobTimeoutMs, idlePollMs, staleAfterMs } = this.settings;
    const deadline = Date.now() + budgetMs;
    const result: DrainResult = { ready: 0, failed: 0, retried: 0, skipped: 0, reaped: 0 };

    // Moves jobs of invocations that died mid-attempt back to retry (best effort).
    await this.queue.maintain(INGEST_DOCUMENT_JOB).catch((error: unknown) => {
      this.logger.warn({ err: error }, 'Queue maintenance failed');
    });

    while (deadline - Date.now() >= jobTimeoutMs) {
      const jobs = await this.queue.fetch<unknown>(INGEST_DOCUMENT_JOB, concurrency);
      if (jobs.length > 0) {
        await Promise.all(jobs.map((job) => this.run(job, result)));
        continue;
      }
      if (
        options.waitForRetries !== true ||
        !(await this.repository.hasProcessingSince(new Date(Date.now() - staleAfterMs)))
      ) {
        break;
      }
      await sleepFor(idlePollMs);
    }

    result.reaped = (
      await this.repository.failStale(
        new Date(Date.now() - staleAfterMs),
        DocumentErrorCode.TIMEOUT,
      )
    ).length;
    if (result.reaped > 0) {
      this.logger.warn({ reaped: result.reaped }, 'Failed documents whose ingestion job was lost');
    }
    return result;
  }

  private async run(job: QueuedJob, result: DrainResult): Promise<void> {
    const payload = IngestDocumentJobSchema.safeParse(job.data);
    if (!payload.success) {
      // Not retryable: the payload will not change. Completed so it is not retried forever.
      this.logger.error({ jobId: job.id }, 'Dropping ingest-document job with an invalid payload');
      await this.queue.complete(INGEST_DOCUMENT_JOB, job);
      result.skipped++;
      return;
    }
    const signal = AbortSignal.timeout(this.settings.jobTimeoutMs);
    try {
      const outcome = await this.ingestion.ingest(payload.data.documentId, {
        signal,
        finalAttempt: job.retryCount >= job.retryLimit,
      });
      await this.queue.complete(INGEST_DOCUMENT_JOB, job);
      result[OUTCOME_COUNTER[outcome.status]]++;
    } catch (error) {
      const code =
        error instanceof IngestionFailure ? error.code : DocumentErrorCode.INGESTION_FAILED;
      await this.queue.fail(INGEST_DOCUMENT_JOB, job, { code }).catch((failError: unknown) => {
        // The job then expires and is retried by maintenance; nothing is lost.
        this.logger.error({ err: failError, jobId: job.id }, 'Could not record a failed attempt');
      });
      result.retried++;
    }
  }
}
