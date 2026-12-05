import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

/** Database access for the health module (module pattern: only repositories touch Prisma). */
@Injectable()
export class HealthRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Round-trips the cheapest possible query; rejects when the database is unreachable. */
  async ping(): Promise<void> {
    await this.prisma.$queryRaw`SELECT 1`;
  }
}
