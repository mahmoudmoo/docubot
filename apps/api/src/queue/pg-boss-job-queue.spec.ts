import { createPgBoss, type PgBossClient, PgBossJobQueue } from './pg-boss-job-queue';

import type { AppConfigService } from '../config/app-config.service';

const config = { get: () => 'postgresql://u:p@localhost:5432/db' } as unknown as AppConfigService;

function fakeBoss(): jest.Mocked<PgBossClient> {
  return {
    start: jest.fn().mockResolvedValue(undefined),
    createQueue: jest.fn().mockResolvedValue(undefined),
    send: jest.fn().mockResolvedValue('job-1'),
    fetch: jest.fn().mockResolvedValue([]),
    complete: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
    supervise: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
  };
}

describe('PgBossJobQueue', () => {
  it('starts pg-boss once, creates each queue once and sends jobs', async () => {
    const boss = fakeBoss();
    const factory = jest.fn().mockResolvedValue(boss);
    const queue = new PgBossJobQueue(config, factory);

    await expect(queue.send('ingest-document', { documentId: 'd1' })).resolves.toBe('job-1');
    await queue.send('ingest-document', { documentId: 'd2' });

    expect(factory).toHaveBeenCalledTimes(1);
    expect(factory).toHaveBeenCalledWith('postgresql://u:p@localhost:5432/db');
    expect(boss.start).toHaveBeenCalledTimes(1);
    expect(boss.createQueue).toHaveBeenCalledTimes(1);
    expect(boss.send).toHaveBeenNthCalledWith(2, 'ingest-document', { documentId: 'd2' });
    expect(boss.on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  it('passes job options when given', async () => {
    const boss = fakeBoss();
    const queue = new PgBossJobQueue(config, jest.fn().mockResolvedValue(boss));

    await queue.send('q', { a: 1 }, { retryLimit: 3 });

    expect(boss.send).toHaveBeenCalledWith('q', { a: 1 }, { retryLimit: 3 });
  });

  it('fetches jobs with their retry metadata and settles exactly the fetched attempt', async () => {
    const boss = fakeBoss();
    boss.fetch.mockResolvedValue([
      { id: 'j1', data: { documentId: 'd1' }, retryCount: 1, retryLimit: 3, extra: true },
    ] as never);
    const queue = new PgBossJobQueue(config, jest.fn().mockResolvedValue(boss));

    const [job] = await queue.fetch('q', 2);
    expect(job).toEqual({ id: 'j1', data: { documentId: 'd1' }, retryCount: 1, retryLimit: 3 });
    expect(boss.fetch).toHaveBeenCalledWith('q', { batchSize: 2, includeMetadata: true });
    expect(boss.createQueue).toHaveBeenCalledTimes(1);

    if (!job) {
      throw new Error('expected a job');
    }
    await queue.complete('q', job);
    await queue.fail('q', job, { code: 'TIMEOUT' });
    await queue.maintain('q');
    expect(boss.complete).toHaveBeenCalledWith('q', { id: 'j1', retryCount: 1 });
    expect(boss.fail).toHaveBeenCalledWith('q', { id: 'j1', retryCount: 1 }, { code: 'TIMEOUT' });
    expect(boss.supervise).toHaveBeenCalledWith('q');
  });

  it('logs pg-boss error events instead of crashing', async () => {
    const boss = fakeBoss();
    const queue = new PgBossJobQueue(config, jest.fn().mockResolvedValue(boss));
    await queue.send('q', {});
    const listener = boss.on.mock.calls[0]?.[1];
    expect(() => listener?.(new Error('connection lost'))).not.toThrow();
  });

  it('retries the start on the next job after a failed start', async () => {
    const boss = fakeBoss();
    boss.start.mockRejectedValueOnce(new Error('db down'));
    const queue = new PgBossJobQueue(config, jest.fn().mockResolvedValue(boss));

    await expect(queue.send('q', {})).rejects.toThrow('db down');
    await expect(queue.send('q', {})).resolves.toBe('job-1');
    expect(boss.start).toHaveBeenCalledTimes(2);
  });

  it('stops a started instance on shutdown and ignores one that never started', async () => {
    const boss = fakeBoss();
    const queue = new PgBossJobQueue(config, jest.fn().mockResolvedValue(boss));
    await queue.onModuleDestroy();
    expect(boss.stop).not.toHaveBeenCalled();

    await queue.send('q', {});
    await queue.onModuleDestroy();
    expect(boss.stop).toHaveBeenCalledWith({ graceful: false, wait: true });
  });

  it('builds a publisher-only pg-boss instance', async () => {
    const boss = await createPgBoss('postgresql://u:p@localhost:5432/db');
    expect(typeof boss.send).toBe('function');
  });
});
