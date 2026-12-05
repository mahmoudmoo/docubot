import { RateLimitRepository } from './rate-limit.repository';

import type { PrismaService } from '../../database/prisma.service';

describe('RateLimitRepository (unit)', () => {
  it('upserts the window in one statement and returns it', async () => {
    const row = { hits: 2, expiresAt: new Date() };
    const $queryRaw = jest.fn().mockResolvedValue([row]);
    const repository = new RateLimitRepository({ $queryRaw } as unknown as PrismaService);

    await expect(repository.hit('k', 60_000)).resolves.toBe(row);
    const [strings] = $queryRaw.mock.calls[0] as [TemplateStringsArray];
    expect(strings.join('?')).toMatch(/ON CONFLICT \("key"\) DO UPDATE/);
  });

  it('fails loudly if the upsert returns nothing', async () => {
    const $queryRaw = jest.fn().mockResolvedValue([]);
    const repository = new RateLimitRepository({ $queryRaw } as unknown as PrismaService);

    await expect(repository.hit('k', 60_000)).rejects.toThrow('no row');
  });

  it('deletes expired windows', async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 3 });
    const repository = new RateLimitRepository({
      rateLimitBucket: { deleteMany },
    } as unknown as PrismaService);
    const now = new Date();

    await expect(repository.deleteExpired(now)).resolves.toBe(3);
    expect(deleteMany).toHaveBeenCalledWith({ where: { expiresAt: { lt: now } } });
  });
});
