import { Global, Module } from '@nestjs/common';

import { JOB_QUEUE } from './job-queue';
import { PgBossJobQueue } from './pg-boss-job-queue';

/** Provides {@link JOB_QUEUE} (pg-boss) to every feature module. */
@Global()
@Module({
  providers: [{ provide: JOB_QUEUE, useClass: PgBossJobQueue }],
  exports: [JOB_QUEUE],
})
export class QueueModule {}
