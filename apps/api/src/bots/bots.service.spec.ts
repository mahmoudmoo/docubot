import { BadRequestException, NotFoundException } from '@nestjs/common';

import { ErrorCode } from '@docubot/shared';

import { PUBLIC_KEY_PATTERN } from '../database/seed/public-key';
import { BotsService } from './bots.service';

import type { AppConfigService } from '../config/app-config.service';
import type { BotRecord } from './bots.repository';

const bot: BotRecord = {
  publicKey: 'bot_aaaaaaaaaaaaaaaa',
  name: 'Assistant',
  welcomeMessage: 'Hi',
  color: '#4F46E5',
  suggestedQuestions: [],
  allowedDomains: [],
  similarityThreshold: 0.6,
};

function setup(env = 'test') {
  const bots = {
    findByWorkspace: jest.fn().mockResolvedValue(bot),
    update: jest.fn().mockResolvedValue(bot),
    rotateKey: jest
      .fn()
      .mockImplementation((_id: string, publicKey: string) =>
        Promise.resolve({ ...bot, publicKey }),
      ),
  };
  const config = { get: jest.fn().mockReturnValue(env) };
  const service = new BotsService(bots as never, config as unknown as AppConfigService);
  return { bots, service };
}

describe('BotsService', () => {
  it('get: returns the bot of the workspace, 404 when missing', async () => {
    const { bots, service } = setup();
    await expect(service.get('w1')).resolves.toBe(bot);
    expect(bots.findByWorkspace).toHaveBeenCalledWith('w1');

    bots.findByWorkspace.mockResolvedValue(null);
    await expect(service.get('w1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('update: copies only the provided editable fields', async () => {
    const { bots, service } = setup();
    await service.update('w1', { name: 'Smile Bot', similarityThreshold: 0.7 });
    expect(bots.update).toHaveBeenCalledWith('w1', { name: 'Smile Bot', similarityThreshold: 0.7 });
  });

  it('update: copies every field when all are given', async () => {
    const { bots, service } = setup();
    const input = {
      name: 'Bot',
      welcomeMessage: 'Hello',
      color: '#0F766E',
      suggestedQuestions: ['Opening hours?'],
      allowedDomains: ['a.example'],
      similarityThreshold: 0.8,
    };
    await service.update('w1', input);
    expect(bots.update).toHaveBeenCalledWith('w1', input);
  });

  it('update: rejects a low-contrast colour with LOW_CONTRAST and writes nothing', async () => {
    const { bots, service } = setup();
    const error = await service.update('w1', { color: '#FFFF00' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      code: ErrorCode.LOW_CONTRAST,
    });
    expect(bots.update).not.toHaveBeenCalled();
  });

  it('update: accepts any colour that passes 4.5:1', async () => {
    const { service } = setup();
    await expect(service.update('w1', { color: '#1E3A8A' })).resolves.toBe(bot);
  });

  it('update: localhost is allowed outside production and rejected in production', async () => {
    await expect(
      setup('development').service.update('w1', { allowedDomains: ['localhost'] }),
    ).resolves.toBe(bot);
    await expect(
      setup('test').service.update('w1', { allowedDomains: ['localhost'] }),
    ).resolves.toBe(bot);

    const prod = setup('production');
    await expect(
      prod.service.update('w1', { allowedDomains: ['a.example', 'localhost'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prod.bots.update).not.toHaveBeenCalled();
    await expect(
      prod.service.update('w1', { allowedDomains: ['a.example', '*.b.example'] }),
    ).resolves.toBe(bot);
  });

  it('update: 404 when the workspace has no bot', async () => {
    const { bots, service } = setup();
    bots.update.mockResolvedValue(null);
    await expect(service.update('w1', { name: 'Abc' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rotateKey: stores a fresh well-formed key different from the previous one', async () => {
    const { bots, service } = setup();
    const first = await service.rotateKey('w1');
    const second = await service.rotateKey('w1');
    expect(first.publicKey).toMatch(PUBLIC_KEY_PATTERN);
    expect(first.publicKey).not.toBe(bot.publicKey);
    expect(second.publicKey).not.toBe(first.publicKey);
    expect(bots.rotateKey).toHaveBeenCalledWith('w1', first.publicKey);
  });

  it('rotateKey: 404 when the workspace has no bot', async () => {
    const { bots, service } = setup();
    bots.rotateKey.mockResolvedValue(null);
    await expect(service.rotateKey('w1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
