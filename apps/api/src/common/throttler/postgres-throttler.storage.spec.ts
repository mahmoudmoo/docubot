import { Logger } from '@nestjs/common';

import { PostgresThrottlerStorage } from './postgres-throttler.storage';

import type { RateLimitRepository } from './rate-limit.repository';

function setup(hits: number, secondsLeft = 42) {
  const repository = {
    hit: jest
      .fn()
      .mockResolvedValue({ hits, expiresAt: new Date(Date.now() + secondsLeft * 1000) }),
    deleteExpired: jest.fn().mockResolvedValue(0),
  };
  const storage = new PostgresThrottlerStorage(repository as unknown as RateLimitRepository);
  storage.random = () => 0.5;
  return { storage, repository };
}

describe('PostgresThrottlerStorage', () => {
  it('counts the hit in Postgres and reports the window', async () => {
    const { storage, repository } = setup(3);

    const record = await storage.increment('key', 60_000, 5);

    expect(repository.hit).toHaveBeenCalledWith('key', 60_000);
    expect(record).toEqual({
      totalHits: 3,
      timeToExpire: 42,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('allows exactly `limit` hits and blocks the next one until the window ends', async () => {
    expect((await setup(5).storage.increment('k', 60_000, 5)).isBlocked).toBe(false);

    const blocked = await setup(6, 30).storage.increment('k', 60_000, 5);
    expect(blocked).toMatchObject({ isBlocked: true, timeToBlockExpire: 30 });
  });

  it('never reports less than one second left', async () => {
    const record = await setup(9, -5).storage.increment('k', 60_000, 5);

    expect(record.timeToExpire).toBe(1);
  });

  it('occasionally sweeps expired windows', async () => {
    const { storage, repository } = setup(1);
    storage.random = () => 0;

    await storage.increment('k', 60_000, 5);

    expect(repository.deleteExpired).toHaveBeenCalledWith(expect.any(Date));
  });

  it('does not fail the request when the sweep fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { storage, repository } = setup(1);
    storage.random = () => 0;
    repository.deleteExpired.mockRejectedValue(new Error('db busy'));

    await expect(storage.increment('k', 60_000, 5)).resolves.toMatchObject({ totalHits: 1 });
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
