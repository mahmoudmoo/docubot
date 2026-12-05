import { Test } from '@nestjs/testing';

import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  async function setup(): Promise<{
    controller: HealthController;
    check: jest.Mock;
    ready: jest.Mock;
  }> {
    const check = jest.fn();
    const ready = jest.fn();
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HealthService, useValue: { check, ready } }],
    }).compile();
    return { controller: moduleRef.get(HealthController), check, ready };
  }

  it('returns what HealthService.check reports', async () => {
    const { controller, check } = await setup();
    const report = { status: 'ok' as const, version: '9.9.9', uptime: 1 };
    check.mockReturnValue(report);

    expect(controller.check()).toBe(report);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('returns what HealthService.ready reports', async () => {
    const { controller, ready } = await setup();
    const report = { status: 'ok' as const, database: 'ok' as const };
    ready.mockResolvedValue(report);

    await expect(controller.ready()).resolves.toBe(report);
  });
});
