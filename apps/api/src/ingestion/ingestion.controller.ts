import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';

import { Public } from '../auth/decorators/public.decorator';
import { CronSecretGuard } from './guards/cron-secret.guard';
import { type DrainResult, IngestionWorker } from './ingestion.worker';

/**
 * Internal route for Vercel Cron: the daily safety net that drains jobs no upload or dashboard
 * poll picked up. Not a user session route (`@Public`); authenticated by {@link CronSecretGuard}.
 * Vercel Cron only sends GET requests.
 */
@Public()
@ApiExcludeController()
@UseGuards(CronSecretGuard)
@Controller('internal/ingestion')
export class IngestionController {
  constructor(private readonly worker: IngestionWorker) {}

  /** Runs due ingestion jobs within the time budget and reports the counts. */
  @Get('drain')
  drain(): Promise<DrainResult> {
    return this.worker.drain();
  }
}
