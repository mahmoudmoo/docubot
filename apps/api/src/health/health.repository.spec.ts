import { HealthRepository } from './health.repository';

import type { PrismaService } from '../database/prisma.service';

describe('HealthRepository', () => {
  it('pings the database with SELECT 1', async () => {
    const $queryRaw = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const repository = new HealthRepository({ $queryRaw } as unknown as PrismaService);

    await repository.ping();

    const [strings] = $queryRaw.mock.calls[0] as [TemplateStringsArray];
    expect(strings.join('')).toBe('SELECT 1');
  });

  it('rejects when the query fails', async () => {
    const $queryRaw = jest.fn().mockRejectedValue(new Error('down'));
    const repository = new HealthRepository({ $queryRaw } as unknown as PrismaService);

    await expect(repository.ping()).rejects.toThrow('down');
  });
});
