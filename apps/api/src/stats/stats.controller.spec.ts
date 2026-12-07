import 'reflect-metadata';

import { StatsController } from './stats.controller';

describe('StatsController', () => {
  it('scopes the overview to the workspace of the authenticated user', async () => {
    const service = { overview: jest.fn().mockResolvedValue({ ok: true }) };
    const controller = new StatsController(service as never);

    await controller.overview({ workspaceId: 'ws-1' } as never, { range: '30d' } as never);

    expect(service.overview).toHaveBeenCalledWith('ws-1', '30d');
  });

  it('lets only the browser cache the answer, per session, for a minute', () => {
    const headers = Reflect.getMetadata(
      '__headers__',
      Reflect.get(StatsController.prototype, 'overview'),
    ) as {
      name: string;
      value: string;
    }[];
    expect(headers).toEqual(
      expect.arrayContaining([
        { name: 'Cache-Control', value: 'private, max-age=60' },
        { name: 'Vary', value: 'Cookie' },
      ]),
    );
  });
});
