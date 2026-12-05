import { ServiceUnavailableException } from '@nestjs/common';

import { HealthResponseSchema, ReadinessResponseSchema } from '@docubot/shared';

import { version } from '../../package.json';
import { HealthService } from './health.service';

import type { AppConfigService } from '../config/app-config.service';
import type { HealthRepository } from './health.repository';

function setup(appVersion?: string): { service: HealthService; ping: jest.Mock } {
  const config = { get: jest.fn().mockReturnValue(appVersion) };
  const ping = jest.fn().mockResolvedValue(undefined);
  const service = new HealthService(
    config as unknown as AppConfigService,
    { ping } as unknown as HealthRepository,
  );
  return { service, ping };
}

describe('HealthService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('check', () => {
    it('reports the deployed commit from APP_VERSION', () => {
      jest.spyOn(process, 'uptime').mockReturnValue(3);
      const sha = '9ffba022330a7801676a3b550d8517300969d15e';

      const result = setup(sha).service.check();

      expect(result).toEqual({ status: 'ok', version: sha, uptime: 3 });
      expect(HealthResponseSchema.safeParse(result).success).toBe(true);
    });

    it('falls back to the package version when APP_VERSION is not set', () => {
      jest.spyOn(process, 'uptime').mockReturnValue(42.5);

      expect(setup().service.check()).toEqual({ status: 'ok', version, uptime: 42.5 });
    });

    it('never touches the database', () => {
      const { service, ping } = setup();

      service.check();

      expect(ping).not.toHaveBeenCalled();
    });
  });

  describe('ready', () => {
    it('reports ok when the database answers', async () => {
      const { service, ping } = setup();

      const result = await service.ready();

      expect(ping).toHaveBeenCalledTimes(1);
      expect(ReadinessResponseSchema.parse(result)).toEqual({ status: 'ok', database: 'ok' });
    });

    it('throws 503 without leaking the driver error when the database is unreachable', async () => {
      const { service, ping } = setup();
      ping.mockRejectedValue(new Error('connect ECONNREFUSED db.internal:5432'));

      const error = await service.ready().catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getStatus()).toBe(503);
      expect((error as ServiceUnavailableException).message).toBe('Database unavailable');
    });
  });
});
