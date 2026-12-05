import { type ConfigService } from '@nestjs/config';

import { AppConfigService } from './app-config.service';
import { type Env } from './env.schema';

describe('AppConfigService', () => {
  it('reads typed values from ConfigService with inference enabled', () => {
    const get = jest.fn().mockReturnValue(4000);
    const service = new AppConfigService({ get } as unknown as ConfigService<Env, true>);

    expect(service.get('API_PORT')).toBe(4000);
    expect(get).toHaveBeenCalledWith('API_PORT', { infer: true });
  });
});
