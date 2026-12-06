import { Logger } from '@nestjs/common';

import { IngestionFailure, type IngestionService, type IngestOutcome } from './ingestion.service';
import { DEFAULT_INGESTION_SETTINGS, IngestionWorker } from './ingestion.worker';

import type { JobQueue, QueuedJob } from '../queue/job-queue';
import type { IngestionRepository } from './ingestion.repository';

const job = (id: string, data: unknown = { documentId: id }, retryCount = 0): QueuedJob => ({
  id: `job-${id}`,
  data,
  retryCount,
  retryLimit: 3,
});

function setup(batches: QueuedJob[][], settings = {}) {
  const queue = {
    send: jest.fn(),
    fetch: jest.fn(),
    complete: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
    maintain: jest.fn().mockResolvedValue(undefined),
  };
  for (const batch of batches) {
    queue.fetch.mockResolvedValueOnce(batch);
  }
  queue.fetch.mockResolvedValue([]);
  const ingestion = {
    ingest: jest
      .fn<Promise<IngestOutcome>, [string, { finalAttempt: boolean; signal: AbortSignal }]>()
      .mockResolvedValue({ status: 'ready', chunkCount: 2 }),
  };
  const repository = {
    hasProcessingSince: jest.fn().mockResolvedValue(false),
    failStale: jest.fn().mockResolvedValue([]),
  };
  const worker = new IngestionWorker(
    queue as JobQueue,
    ingestion as unknown as IngestionService,
    repository as unknown as IngestionRepository,
    { budgetMs: 60_000, jobTimeoutMs: 1_000, idlePollMs: 1, ...settings },
  );
  return { worker, queue, ingestion, repository };
}

describe('IngestionWorker.drain', () => {
  let logs: jest.SpyInstance[];

  beforeEach(() => {
    logs = (['log', 'warn', 'error'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
  });

  afterEach(() => {
    for (const spy of logs) {
      spy.mockRestore();
    }
  });

  it('uses 2 parallel jobs and a budget under the 300 s function limit by default', () => {
    expect(DEFAULT_INGESTION_SETTINGS.concurrency).toBe(2);
    expect(DEFAULT_INGESTION_SETTINGS.budgetMs).toBeLessThan(300_000);
    expect(DEFAULT_INGESTION_SETTINGS.jobTimeoutMs).toBeLessThan(
      DEFAULT_INGESTION_SETTINGS.budgetMs,
    );
  });

  it('maintains the queue, runs due jobs two at a time until none is left and completes them', async () => {
    const { worker, queue, ingestion } = setup([[job('a'), job('b')], [job('c')]]);

    await expect(worker.drain()).resolves.toEqual({
      ready: 3,
      failed: 0,
      retried: 0,
      skipped: 0,
      reaped: 0,
    });

    expect(queue.maintain).toHaveBeenCalledWith('ingest-document');
    expect(queue.fetch).toHaveBeenCalledWith('ingest-document', 2);
    expect(queue.fetch).toHaveBeenCalledTimes(3);
    expect(ingestion.ingest.mock.calls.map(([id]) => id)).toEqual(['a', 'b', 'c']);
    expect(queue.complete).toHaveBeenCalledTimes(3);
    expect(queue.complete).toHaveBeenCalledWith('ingest-document', job('a'));
  });

  it('flags the last allowed attempt as final', async () => {
    const { worker, ingestion } = setup([[job('a', { documentId: 'a' }, 3), job('b')]]);

    await worker.drain();

    expect(ingestion.ingest.mock.calls.map(([, attempt]) => attempt.finalAttempt)).toEqual([
      true,
      false,
    ]);
    expect(ingestion.ingest.mock.calls[0]?.[1].signal).toBeInstanceOf(AbortSignal);
  });

  it('counts FAILED and skipped outcomes and completes those jobs too', async () => {
    const { worker, queue, ingestion } = setup([[job('a'), job('b')]]);
    ingestion.ingest
      .mockResolvedValueOnce({ status: 'failed', error: 'EMBEDDING_FAILED' })
      .mockResolvedValueOnce({ status: 'skipped' });

    await expect(worker.drain()).resolves.toMatchObject({ failed: 1, skipped: 1 });
    expect(queue.complete).toHaveBeenCalledTimes(2);
  });

  it('fails the attempt with its code so pg-boss retries it with backoff', async () => {
    const { worker, queue, ingestion } = setup([[job('a'), job('b')]]);
    ingestion.ingest
      .mockRejectedValueOnce(new IngestionFailure('EMBEDDING_FAILED', true))
      .mockRejectedValueOnce(new Error('db down'));

    await expect(worker.drain()).resolves.toMatchObject({ retried: 2 });
    expect(queue.fail).toHaveBeenCalledWith('ingest-document', job('a'), {
      code: 'EMBEDDING_FAILED',
    });
    expect(queue.fail).toHaveBeenCalledWith('ingest-document', job('b'), {
      code: 'INGESTION_FAILED',
    });
    expect(queue.complete).not.toHaveBeenCalled();
  });

  it('keeps draining when recording a failed attempt fails (the job expires and retries)', async () => {
    const { worker, queue, ingestion } = setup([[job('a')], [job('b')]]);
    ingestion.ingest.mockRejectedValueOnce(new IngestionFailure('TIMEOUT', true));
    queue.fail.mockRejectedValueOnce(new Error('connection lost'));

    await expect(worker.drain()).resolves.toMatchObject({ retried: 1, ready: 1 });
  });

  it('drops a job with an invalid payload without running it', async () => {
    const { worker, queue, ingestion } = setup([[job('x', { documentId: 42 })]]);

    await expect(worker.drain()).resolves.toMatchObject({ skipped: 1 });
    expect(ingestion.ingest).not.toHaveBeenCalled();
    expect(queue.complete).toHaveBeenCalledWith('ingest-document', job('x', { documentId: 42 }));
  });

  it('keeps going when queue maintenance fails', async () => {
    const { worker, queue } = setup([[job('a')]]);
    queue.maintain.mockRejectedValue(new Error('maintenance failed'));

    await expect(worker.drain()).resolves.toMatchObject({ ready: 1 });
  });

  it('waits for scheduled retries only when asked to and while documents are PROCESSING', async () => {
    const { worker, queue, repository } = setup([[], [job('a')]]);
    repository.hasProcessingSince.mockResolvedValueOnce(true).mockResolvedValue(false);

    await expect(worker.drain({ waitForRetries: true })).resolves.toMatchObject({ ready: 1 });
    expect(queue.fetch).toHaveBeenCalledTimes(3);
    expect(repository.hasProcessingSince).toHaveBeenCalledWith(expect.any(Date));

    const idle = setup([[], [job('a')]]);
    idle.repository.hasProcessingSince.mockResolvedValue(true);
    await expect(idle.worker.drain()).resolves.toMatchObject({ ready: 0 });
    expect(idle.queue.fetch).toHaveBeenCalledTimes(1);
  });

  it('starts no job without enough budget left for a whole attempt', async () => {
    const { worker, queue, repository } = setup([[job('a')]], { budgetMs: 500 });

    await expect(worker.drain()).resolves.toMatchObject({ ready: 0 });
    expect(queue.fetch).not.toHaveBeenCalled();
    expect(repository.failStale).toHaveBeenCalled();
  });

  it('fails documents stuck in PROCESSING past the stale limit with TIMEOUT', async () => {
    const { worker, repository } = setup([], { staleAfterMs: 60_000 });
    repository.failStale.mockResolvedValue(['d1', 'd2']);
    const before = Date.now();

    await expect(worker.drain()).resolves.toMatchObject({ reaped: 2 });

    const [cutoff, code] = repository.failStale.mock.calls[0] as [Date, string];
    expect(code).toBe('TIMEOUT');
    expect(cutoff.getTime()).toBeLessThanOrEqual(before - 60_000 + 1_000);
    expect(cutoff.getTime()).toBeGreaterThanOrEqual(before - 60_000);
  });
});
