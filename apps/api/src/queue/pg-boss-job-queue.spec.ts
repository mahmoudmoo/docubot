import { createPgBoss, type PgBossClient, PgBossJobQueue } from './pg-boss-job-queue';

import type { AppConfigService } from '../config/app-config.service';

const config = { get: () => 'postgresql://u:p@localhost:5432/db' } as unknown as AppConfigService;

function fakeBoss(): jest.Mocked<PgBossClient> {
  return {
    start: jest.fn().mockResolvedValue(undefined),
    createQueue: jest.fn().mockResolvedValue(undefined),
    send: jest.fn().mockResolvedValue('job-1'),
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
