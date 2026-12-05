import { Global, Module } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import { VectorRepository } from './vector.repository';

/** Global so every feature repository can inject `PrismaService` without re-importing. */
@Global()
@Module({
  providers: [PrismaService, VectorRepository],
  exports: [PrismaService, VectorRepository],
})
export class DatabaseModule {}
