/** Retry and expiry policy of a job (pg-boss semantics). */
export interface JobOptions {
  /** Retries after the first attempt before the job is failed for good. */
  retryLimit?: number;
  /** Seconds before the first retry. */
  retryDelay?: number;
  /** Exponential backoff (with jitter) on top of `retryDelay`. */
  retryBackoff?: boolean;
  /** Upper bound of the backoff, in seconds. */
  retryDelayMax?: number;
  /** Seconds a job may stay active before it counts as lost and is retried. */
  expireInSeconds?: number;
}

/** A job claimed by {@link JobQueue.fetch}. */
export interface QueuedJob<T = unknown> {
  id: string;
  /** Untrusted until validated: whatever was stored when the job was sent. */
  data: T;
  /** 0 on the first attempt, +1 on every retry. */
  retryCount: number;
  retryLimit: number;
}

/**
 * Background jobs. Feature code depends on this interface (token {@link JOB_QUEUE}), not on
 * pg-boss, so services stay unit-testable and the queue backend stays swappable.
 *
 * There is no long-running worker (the API is serverless): consumers *pull* jobs with
 * {@link fetch} on demand and settle each with {@link complete} or {@link fail}.
 */
export interface JobQueue {
  /**
   * Enqueues one job.
   *
   * @returns the job id.
   * @throws when the queue cannot be reached.
   */
  send: (
    name: string,
    data: Record<string, unknown>,
    options?: JobOptions,
  ) => Promise<string | null>;
  /** Claims up to `batchSize` jobs that are due; an empty array when there are none. */
  fetch: <T>(name: string, batchSize: number) => Promise<QueuedJob<T>[]>;
  /** Marks the attempt as done. */
  complete: (name: string, job: QueuedJob) => Promise<void>;
  /** Marks the attempt as failed: retried per the job's policy, or failed for good. */
  fail: (name: string, job: QueuedJob, reason: Record<string, unknown>) => Promise<void>;
  /**
   * Runs queue maintenance once: jobs whose worker vanished past `expireInSeconds` (e.g. a
   * serverless invocation that was killed) are moved back to retry, or failed for good.
   */
  maintain: (name: string) => Promise<void>;
}

export const JOB_QUEUE = Symbol('JOB_QUEUE');
