import { Prisma } from '../generated/prisma/client';
import { BotsRepository } from './bots.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const bot = { findUnique: jest.fn(), update: jest.fn() };
  return { bot, repository: new BotsRepository({ bot } as unknown as PrismaService) };
}

const missing = () =>
  new Prisma.PrismaClientKnownRequestError('missing', { code: 'P2025', clientVersion: 'x' });

describe('BotsRepository', () => {
  it('finds by workspace and by public key, selecting only exposed fields', async () => {
    const { bot, repository } = setup();
    bot.findUnique.mockResolvedValue({ name: 'Bot' });
    await repository.findByWorkspace('w1');
    await repository.findByPublicKey('bot_x');
    const calls = bot.findUnique.mock.calls as [{ where: object; select: Record<string, true> }][];
    expect(calls[0]?.[0].where).toEqual({ workspaceId: 'w1' });
    expect(calls[1]?.[0].where).toEqual({ publicKey: 'bot_x' });
    expect(calls[0]?.[0].select).not.toHaveProperty('workspaceId');
    expect(calls[0]?.[0].select).not.toHaveProperty('id');
  });

  it('update and rotateKey write by workspace', async () => {
    const { bot, repository } = setup();
    bot.update.mockResolvedValue({ name: 'Bot' });
    await repository.update('w1', { name: 'New' });
    await repository.rotateKey('w1', 'bot_new');
    expect(bot.update).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { workspaceId: 'w1' }, data: { name: 'New' } }),
    );
    expect(bot.update).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { workspaceId: 'w1' }, data: { publicKey: 'bot_new' } }),
    );
  });

  it('returns null on P2025 and rethrows other errors', async () => {
    const { bot, repository } = setup();
    bot.update.mockRejectedValueOnce(missing());
    await expect(repository.update('w1', {})).resolves.toBeNull();
    bot.update.mockRejectedValueOnce(missing());
    await expect(repository.rotateKey('w1', 'k')).resolves.toBeNull();
    bot.update.mockRejectedValueOnce(new Error('db down'));
    await expect(repository.update('w1', {})).rejects.toThrow('db down');
  });
});
