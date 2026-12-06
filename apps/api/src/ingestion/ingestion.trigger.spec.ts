import { Logger } from '@nestjs/common';

import { IngestionTrigger, type WaitUntil } from './ingestion.trigger';

import type { DrainResult, IngestionWorker } from './ingestion.worker';

const RESULT: DrainResult = { ready: 1, failed: 0, retried: 0, skipped: 0, reaped: 0 };

function setup(drain: jest.Mock = jest.fn().mockResolvedValue(RESULT)) {
  const waitUntil = jest.fn<undefined, Parameters<WaitUntil>>();
  const trigger = new IngestionTrigger({ drain } as unknown as IngestionWorker, waitUntil);
  return { trigger, drain, waitUntil };
}

describe('IngestionTrigger', () => {
  let logs: jest.SpyInstance[];

  beforeEach(() => {
    logs = (['log', 'error'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
  });

  afterEach(() => {
    for (const spy of logs) {
      spy.mockRestore();
    }
  });

  it('runs a drain in the background and hands it to waitUntil', async () => {
    const { trigger, drain, waitUntil } = setup();

    trigger.kick({ waitForRetries: true });

    expect(drain).toHaveBeenCalledWith({ waitForRetries: true });
    expect(waitUntil).toHaveBeenCalledWith(expect.any(Promise));
    await trigger.idle();
    expect(logs[0]).toHaveBeenCalledWith(RESULT, 'Ingestion drain finished');
  });

  it('runs at most one drain per instance, and a new one after it finished', async () => {
    let finish: (result: DrainResult) => void = () => undefined;
    const drain = jest.fn(
      () =>
        new Promise<DrainResult>((resolve) => {
          finish = resolve;
        }),
    );
    const { trigger } = setup(drain);

    trigger.kick();
    trigger.kick();
    expect(drain).toHaveBeenCalledTimes(1);

    finish(RESULT);
    await trigger.idle();
    drain.mockResolvedValueOnce(RESULT);
    trigger.kick();
    expect(drain).toHaveBeenCalledTimes(2);
    await trigger.onModuleDestroy();
  });

  it('never throws: a failed drain is logged and the next kick runs again', async () => {
    const { trigger, drain } = setup(jest.fn().mockRejectedValueOnce(new Error('db down')));

    expect(() => {
      trigger.kick();
    }).not.toThrow();
    await trigger.idle();

    expect(logs[1]).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) as unknown }),
      'Ingestion drain failed',
    );
    drain.mockResolvedValueOnce(RESULT);
    trigger.kick();
    expect(drain).toHaveBeenCalledTimes(2);
  });

  it('is idle when nothing runs', async () => {
    const { trigger } = setup();
    await expect(trigger.idle()).resolves.toBeUndefined();
    await expect(trigger.onModuleDestroy()).resolves.toBeUndefined();
  });
});
