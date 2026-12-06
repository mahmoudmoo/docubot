import { PublicRepository } from './public.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const prisma = {
    bot: { findUnique: jest.fn() },
    conversation: { findFirst: jest.fn() },
    message: { findFirst: jest.fn() },
  };
  return { prisma, repository: new PublicRepository(prisma as unknown as PrismaService) };
}

const bot = { id: 'b1', workspaceId: 'w1' };
const VISITOR = '0b6f0a7e-3f1c-4c8e-9a51-2c1d8f0e4b7a';

describe('PublicRepository', () => {
  it('resolves a bot by public key with its business name and language', async () => {
    const { prisma, repository } = setup();
    prisma.bot.findUnique.mockResolvedValue({
      id: 'b1',
      workspaceId: 'w1',
      name: 'Smile Assistant',
      welcomeMessage: 'Hi',
      color: '#4F46E5',
      suggestedQuestions: [],
      allowedDomains: ['localhost'],
      workspace: { name: 'Smile Care', defaultLanguage: 'AUTO' },
    });

    await expect(repository.findBotByPublicKey('bot_x')).resolves.toEqual({
      id: 'b1',
      workspaceId: 'w1',
      name: 'Smile Assistant',
      welcomeMessage: 'Hi',
      color: '#4F46E5',
      suggestedQuestions: [],
      allowedDomains: ['localhost'],
      businessName: 'Smile Care',
      defaultLanguage: 'AUTO',
    });
    expect(prisma.bot.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { publicKey: 'bot_x' } }),
    );
  });

  it('returns null for an unknown or rotated key', async () => {
    const { prisma, repository } = setup();
    prisma.bot.findUnique.mockResolvedValue(null);
    await expect(repository.findBotByPublicKey('bot_old')).resolves.toBeNull();
  });

  it('checks conversation ownership by tenant, bot, widget source and visitor', async () => {
    const { prisma, repository } = setup();
    prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'c1' }).mockResolvedValueOnce(null);

    await expect(repository.visitorOwnsConversation(bot, 'c1', VISITOR)).resolves.toBe(true);
    await expect(repository.visitorOwnsConversation(bot, 'c1', VISITOR)).resolves.toBe(false);
    expect(prisma.conversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', workspaceId: 'w1', botId: 'b1', source: 'WIDGET', visitorId: VISITOR },
      select: { id: true },
    });
  });

  it('checks message ownership through its conversation', async () => {
    const { prisma, repository } = setup();
    prisma.message.findFirst.mockResolvedValueOnce({ id: 'm1' }).mockResolvedValueOnce(null);

    await expect(repository.visitorOwnsMessage(bot, 'm1', VISITOR)).resolves.toBe(true);
    await expect(repository.visitorOwnsMessage(bot, 'm1', VISITOR)).resolves.toBe(false);
    expect(prisma.message.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'm1',
        workspaceId: 'w1',
        conversation: { botId: 'b1', source: 'WIDGET', visitorId: VISITOR },
      },
      select: { id: true },
    });
  });
});
