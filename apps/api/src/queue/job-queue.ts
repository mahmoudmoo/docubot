/**
 * Publishes background jobs. Feature code depends on this interface (token {@link JOB_QUEUE}),
 * not on pg-boss, so services stay unit-testable and the queue backend stays swappable.
 */
export interface JobQueue {
  /**
   * Enqueues one job.
   *
   * @returns the job id.
   * @throws when the queue cannot be reached.
   */
  send: (name: string, data: Record<string, unknown>) => Promise<string | null>;
}

export const JOB_QUEUE = Symbol('JOB_QUEUE');
