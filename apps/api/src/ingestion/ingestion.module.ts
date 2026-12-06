import { Module } from '@nestjs/common';

import { CronSecretGuard } from './guards/cron-secret.guard';
import { IngestionController } from './ingestion.controller';
import { IngestionPublisher } from './ingestion.publisher';
import { IngestionRepository } from './ingestion.repository';
import { IngestionService } from './ingestion.service';
import { IngestionTrigger } from './ingestion.trigger';
import { IngestionWorker } from './ingestion.worker';

/**
 * The ingestion pipeline: publish `ingest-document` jobs, drain them on demand (no worker
 * process on Vercel), chunk + embed + store each document. See docs/ARCHITECTURE.md → Ingestion.
 */
@Module({
  controllers: [IngestionController],
  providers: [
    IngestionPublisher,
    IngestionRepository,
    IngestionService,
    IngestionWorker,
    IngestionTrigger,
    CronSecretGuard,
  ],
  exports: [IngestionPublisher, IngestionTrigger],
})
export class IngestionModule {}
