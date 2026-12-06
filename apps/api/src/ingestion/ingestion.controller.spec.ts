import { IngestionController } from './ingestion.controller';

import type { DrainResult, IngestionWorker } from './ingestion.worker';

describe('IngestionController', () => {
  it('drains the queue and returns the counts', async () => {
    const result: DrainResult = { ready: 2, failed: 1, retried: 0, skipped: 0, reaped: 0 };
    const worker = { drain: jest.fn().mockResolvedValue(result) };

    await expect(
      new IngestionController(worker as unknown as IngestionWorker).drain(),
    ).resolves.toEqual(result);
    expect(worker.drain).toHaveBeenCalledWith();
  });
});
