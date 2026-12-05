import { HealthRepository } from '../../src/health/health.repository';
import { useTestDatabase } from '../db';

import type { PrismaService } from '../../src/database/prisma.service';

describe('HealthRepository (integration)', () => {
  const db = useTestDatabase();

  it('pings a real Postgres', async () => {
    const repository = new HealthRepository(db.prisma as unknown as PrismaService);

    await expect(repository.ping()).resolves.toBeUndefined();
  });
});
