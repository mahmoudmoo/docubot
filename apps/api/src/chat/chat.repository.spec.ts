import { ChatRepository, FIRST_CONVERSATION_NUMBER } from './chat.repository';

import type { PrismaService } from '../database/prisma.service';

function setup(maxNumber: number | null = null) {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    conversation: {
      aggregate: jest.fn().mockResolvedValue({ _max: { number: maxNumber } }),
      create: jest.fn().mockResolvedValue({ id: 'conv-new' }),
      update: jest.fn().mockResolvedValue({}),
    },
    message: { create: jest.fn().mockResolvedValue({ id: 'msg-1' }) },
  };
  const prisma = {
    bot: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'bot-1',
        similarityThreshold: 0.7,
        workspace: { fallbackMode: 'SAY_ONLY' },
      }),
    },
    conversation: { findFirst: jest.fn().mockResolvedValue({ id: 'conv-1' }) },
    message: {
      findMany: jest.fn().mockResolvedValue([
        { role: 'ASSISTANT', content: 'a1' },
        { role: 'USER', content: 'q1' },
      ]),
    },
    document: { findMany: jest.fn().mockResolvedValue([{ id: 'd1', name: 'faq.txt' }]) },
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  return { tx, prisma, repository: new ChatRepository(prisma as unknown as PrismaService) };
}

describe('ChatRepository', () => {
  it('finds the bot of the workspace, optionally by id, with its fallback mode', async () => {
    const { prisma, repository } = setup();

    await expect(repository.findBot('ws-1')).resolves.toEqual({
      id: 'bot-1',
      similarityThreshold: 0.7,
      fallbackMode: 'SAY_ONLY',
    });
    await repository.findBot('ws-1', 'bot-1');

    const calls = prisma.bot.findFirst.mock.calls as [{ where: unknown }][];
    expect(calls[0]?.[0].where).toEqual({ workspaceId: 'ws-1' });
    expect(calls[1]?.[0].where).toEqual({ workspaceId: 'ws-1', id: 'bot-1' });
  });

  it('returns null when the workspace has no bot', async () => {
    const { prisma, repository } = setup();
    prisma.bot.findFirst.mockResolvedValueOnce(null);

    await expect(repository.findBot('ws-1')).resolves.toBeNull();
  });

  it('checks a conversation against workspace and bot', async () => {
    const { prisma, repository } = setup();

    await expect(repository.conversationExists('ws-1', 'bot-1', 'conv-1')).resolves.toBe(true);
    prisma.conversation.findFirst.mockResolvedValueOnce(null);
    await expect(repository.conversationExists('ws-1', 'bot-1', 'conv-2')).resolves.toBe(false);
    expect(prisma.conversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'conv-1', workspaceId: 'ws-1', botId: 'bot-1' },
      select: { id: true },
    });
  });

  it('returns recent messages oldest first, scoped to the workspace', async () => {
    const { prisma, repository } = setup();

    await expect(repository.recentMessages('ws-1', 'conv-1', 4)).resolves.toEqual([
      { role: 'user', content: 'q1' },
      { role: 'assistant', content: 'a1' },
    ]);
    expect(prisma.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workspaceId: 'ws-1', conversationId: 'conv-1' },
        take: 4,
      }),
    );
  });

  it('maps document names of the workspace, skipping the query for no ids', async () => {
    const { prisma, repository } = setup();

    await expect(repository.documentNames('ws-1', [])).resolves.toEqual(new Map());
    expect(prisma.document.findMany).not.toHaveBeenCalled();
    await expect(repository.documentNames('ws-1', ['d1', 'd2'])).resolves.toEqual(
      new Map([['d1', 'faq.txt']]),
    );
    expect(prisma.document.findMany).toHaveBeenCalledWith({
      where: { workspaceId: 'ws-1', id: { in: ['d1', 'd2'] } },
      select: { id: true, name: true },
    });
  });

  it('creates a numbered conversation under a workspace lock with the first question', async () => {
    const { tx, repository } = setup(null);

    await expect(
      repository.recordQuestion({
        workspaceId: 'ws-1',
        botId: 'bot-1',
        source: 'PLAYGROUND',
        language: 'AR',
        content: 'الكشف بكام؟',
      }),
    ).resolves.toEqual({ conversationId: 'conv-new', messageId: 'msg-1' });

    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.conversation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        workspaceId: 'ws-1',
        botId: 'bot-1',
        number: FIRST_CONVERSATION_NUMBER,
        source: 'PLAYGROUND',
        visitorId: null,
        language: 'AR',
      }) as unknown,
      select: { id: true },
    });
    expect(tx.message.create).toHaveBeenCalledWith({
      data: {
        conversationId: 'conv-new',
        workspaceId: 'ws-1',
        role: 'USER',
        content: 'الكشف بكام؟',
        language: 'AR',
      },
      select: { id: true },
    });
  });

  it('numbers a new conversation after the highest existing one', async () => {
    const { tx, repository } = setup(1042);

    await repository.recordQuestion({
      workspaceId: 'ws-1',
      botId: 'bot-1',
      source: 'WIDGET',
      visitorId: 'v-1',
      language: 'EN',
      content: 'Hi',
    });

    expect(tx.conversation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ number: 1043, visitorId: 'v-1' }) as unknown,
      }),
    );
  });

  it('adds a question to an existing conversation without a new number', async () => {
    const { tx, repository } = setup();

    await expect(
      repository.recordQuestion({
        workspaceId: 'ws-1',
        botId: 'bot-1',
        conversationId: 'conv-1',
        source: 'PLAYGROUND',
        language: 'EN',
        content: 'And?',
      }),
    ).resolves.toEqual({ conversationId: 'conv-1', messageId: 'msg-1' });
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.conversation.create).not.toHaveBeenCalled();
    expect(tx.conversation.update).toHaveBeenCalledWith({
      where: { id: 'conv-1', workspaceId: 'ws-1' },
      data: { lastMessageAt: expect.any(Date) as Date },
    });
  });

  it.each([
    [true, { status: 'UNANSWERED' }],
    [false, {}],
  ])('stores an answer (fallback %s) and keeps UNANSWERED sticky', async (fallback, extra) => {
    const { tx, repository } = setup();

    await expect(
      repository.recordAnswer({
        workspaceId: 'ws-1',
        conversationId: 'conv-1',
        language: 'EN',
        content: 'Answer',
        fallback,
        sources: [],
        retrieval: [],
        latencyMs: 120,
      }),
    ).resolves.toEqual({ messageId: 'msg-1' });
    expect(tx.message.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ role: 'ASSISTANT', fallback, latencyMs: 120 }) as unknown,
      select: { id: true },
    });
    expect(tx.conversation.update).toHaveBeenCalledWith({
      where: { id: 'conv-1', workspaceId: 'ws-1' },
      data: { lastMessageAt: expect.any(Date) as Date, ...extra },
    });
  });
});
