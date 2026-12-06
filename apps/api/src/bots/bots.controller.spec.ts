import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { BotsController } from './bots.controller';
import { UpdateBotDto } from './dto/update-bot.dto';

import type { BotsService } from './bots.service';

const principal = { userId: 'u1', workspaceId: 'w1' };

function setup() {
  const service = {
    get: jest.fn().mockResolvedValue({ name: 'Bot' }),
    update: jest.fn().mockResolvedValue({ name: 'Bot' }),
    rotateKey: jest.fn().mockResolvedValue({ publicKey: 'bot_x' }),
  };
  return { service, controller: new BotsController(service as unknown as BotsService) };
}

describe('BotsController', () => {
  it('get/update/rotateKey use the principal workspace only', async () => {
    const { controller, service } = setup();
    await controller.get(principal);
    await controller.update(principal, Object.assign(new UpdateBotDto(), { name: 'New' }));
    await controller.rotateKey(principal);
    expect(service.get).toHaveBeenCalledWith('w1');
    expect(service.update).toHaveBeenCalledWith('w1', { name: 'New' });
    expect(service.rotateKey).toHaveBeenCalledWith('w1');
  });

  it('is authenticated (no @Public routes)', () => {
    const reflector = new Reflector();
    const handlers = [
      Object.getOwnPropertyDescriptor(BotsController.prototype, 'get')?.value,
      Object.getOwnPropertyDescriptor(BotsController.prototype, 'update')?.value,
      Object.getOwnPropertyDescriptor(BotsController.prototype, 'rotateKey')?.value,
    ] as (() => void)[];
    expect(handlers).toHaveLength(3);
    for (const handler of handlers) {
      expect(reflector.get(IS_PUBLIC_KEY, handler)).toBeUndefined();
    }
  });

  it('PATCH body is validated by the shared schema', () => {
    expect(UpdateBotDto.schema.safeParse({ name: 'A' }).success).toBe(false);
  });
});
