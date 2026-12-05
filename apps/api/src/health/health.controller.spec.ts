import { Test } from '@nestjs/testing';

import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  it('returns what HealthService reports', async () => {
    const report = { status: 'ok' as const, version: '9.9.9', uptime: 1 };
    const check = jest.fn().mockReturnValue(report);
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HealthService, useValue: { check } }],
    }).compile();

    expect(moduleRef.get(HealthController).check()).toBe(report);
    expect(check).toHaveBeenCalledTimes(1);
  });
});
