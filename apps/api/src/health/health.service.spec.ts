import { HealthResponseSchema } from '@docubot/shared';

import { version } from '../../package.json';
import { HealthService } from './health.service';

describe('HealthService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports ok with the package version and process uptime', () => {
    jest.spyOn(process, 'uptime').mockReturnValue(42.5);

    const result = new HealthService().check();

    expect(result).toEqual({ status: 'ok', version, uptime: 42.5 });
    expect(HealthResponseSchema.safeParse(result).success).toBe(true);
  });
});
