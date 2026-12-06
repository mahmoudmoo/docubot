import { Inject, Injectable, Logger, type OnModuleDestroy, Optional } from '@nestjs/common';
import { waitUntil as vercelWaitUntil } from '@vercel/functions';

import { type DrainOptions, type DrainResult, IngestionWorker } from './ingestion.worker';

/** Keeps a serverless invocation alive until the promise settles (Vercel `waitUntil`). */
export type WaitUntil = (promise: Promise<unknown>) => void;

/** DI token to replace `waitUntil` (unit tests). */
export const WAIT_UNTIL = Symbol('WAIT_UNTIL');

/**
 * Starts background ingestion without delaying the response that triggered it.
 *
 * On Vercel, `waitUntil` keeps the function instance running after the response is sent, up
 * to the function's maximum duration, which is what the drain's time budget is sized for.
 * Elsewhere (local dev, E2E, tests) it is a no-op and the long-running Node process simply
 * finishes the promise.
 *
 * At most one drain runs per instance: kicks while one is running are ignored, because the
 * running drain keeps fetching until no job is due.
 */
@Injectable()
export class IngestionTrigger implements OnModuleDestroy {
  private readonly logger = new Logger(IngestionTrigger.name);
  private running: Promise<void> | null = null;

  constructor(
    private readonly worker: IngestionWorker,
    @Optional() @Inject(WAIT_UNTIL) private readonly waitUntil: WaitUntil = vercelWaitUntil,
  ) {}

  /** Starts a drain in the background unless one is already running here. Never throws. */
  kick(options: DrainOptions = {}): void {
    if (this.running) {
      return;
    }
    const run = this.worker
      .drain(options)
      .then((result: DrainResult) => {
        this.logger.log({ ...result }, 'Ingestion drain finished');
      })
      .catch((error: unknown) => {
        // Jobs stay queued and the next trigger picks them up.
        this.logger.error({ err: error }, 'Ingestion drain failed');
      })
      .finally(() => {
        this.running = null;
      });
    this.running = run;
    this.waitUntil(run);
  }

  /** Resolves once no drain is running in this instance. */
  idle(): Promise<void> {
    return this.running ?? Promise.resolve();
  }

  /** Lets a running drain finish before the queue and database connections close. */
  async onModuleDestroy(): Promise<void> {
    await this.idle();
  }
}
