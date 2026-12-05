import { HealthResponseSchema } from '@docubot/shared';

import { version } from '../../package.json';
import { HealthService } from './health.service';

import type { AppConfigService } from '../config/app-config.service';

function serviceWith(appVersion: string | undefined): HealthService {
  const config = { get: jest.fn().mockReturnValue(appVersion) };
  return new HealthService(config as unknown as AppConfigService);
}

describe('HealthService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports the deployed commit from APP_VERSION', () => {
    jest.spyOn(process, 'uptime').mockReturnValue(3);
    const sha = '9ffba022330a7801676a3b550d8517300969d15e';

    const result = serviceWith(sha).check();

    expect(result).toEqual({ status: 'ok', version: sha, uptime: 3 });
    expect(HealthResponseSchema.safeParse(result).success).toBe(true);
  });

  it('falls back to the package version when APP_VERSION is not set', () => {
    jest.spyOn(process, 'uptime').mockReturnValue(42.5);

    const result = serviceWith(undefined).check();

    expect(result).toEqual({ status: 'ok', version, uptime: 42.5 });
  });
});
