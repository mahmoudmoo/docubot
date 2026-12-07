import { ConversationsRepository } from './conversations.repository';
import { MessagesRepository } from './messages.repository';

import type { PrismaService } from '../database/prisma.service';

const row = (messages: unknown[]) => ({
  id: 'c1',
  number: 1001,
  language: 'EN',
  status: 'ANSWERED',
  hasNegativeFeedback: false,
  source: 'WIDGET',
  leadEmail: null,
  lastMessageAt: new Date(),
  messages,
});

describe('ConversationsRepository', () => {
  it('filters by workspace, status/flag and cursor, ordered by (lastMessageAt, id) desc', async () => {
    const findMany = jest.fn().mockResolvedValue([row([{ content: 'hi' }]), row([])]);
    const repository = new ConversationsRepository({
      conversation: { findMany },
    } as unknown as PrismaService);
    const at = new Date('2026-12-01T00:00:00.000Z');

    const rows = await repository.list('ws-1', {
      filter: 'unanswered',
      cursor: { lastMessageAt: at, id: 'x' },
      limit: 4,
    });
    await repository.list('ws-1', { filter: 'negative', limit: 4 });

    const calls = findMany.mock.calls as [{ where: unknown; orderBy: unknown; take: number }][];
    expect(calls[0]?.[0].where).toEqual({
      workspaceId: 'ws-1',
      status: 'UNANSWERED',
      OR: [{ lastMessageAt: { lt: at } }, { lastMessageAt: at, id: { lt: 'x' } }],
    });
    expect(calls[0]?.[0].orderBy).toEqual([{ lastMessageAt: 'desc' }, { id: 'desc' }]);
    expect(calls[0]?.[0].take).toBe(4);
    expect(calls[1]?.[0].where).toEqual({ workspaceId: 'ws-1', hasNegativeFeedback: true });
    expect(rows.map((r) => r.firstQuestion)).toEqual(['hi', '']);
  });

  it('counts the workspace conversations per filter', async () => {
    const count = jest
      .fn()
      .mockResolvedValueOnce(7)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2);
    const repository = new ConversationsRepository({
      conversation: { count },
    } as unknown as PrismaService);

    await expect(repository.counts('ws-1')).resolves.toEqual({
      all: 7,
      unanswered: 3,
      negative: 2,
    });
    expect(count.mock.calls).toEqual([
      [{ where: { workspaceId: 'ws-1' } }],
      [{ where: { workspaceId: 'ws-1', status: 'UNANSWERED' } }],
      [{ where: { workspaceId: 'ws-1', hasNegativeFeedback: true } }],
    ]);
  });

  it('finds a conversation by id and workspace, taking the first USER message as question', async () => {
    const findFirst = jest
      .fn()
      .mockResolvedValueOnce(
        row([
          { role: 'ASSISTANT', content: 'welcome' },
          { role: 'USER', content: 'question' },
        ]),
      )
      .mockResolvedValueOnce(row([]))
      .mockResolvedValueOnce(null);
    const repository = new ConversationsRepository({
      conversation: { findFirst },
    } as unknown as PrismaService);

    const found = await repository.findWithMessages('ws-1', 'c1');
    const empty = await repository.findWithMessages('ws-1', 'c1');
    const missing = await repository.findWithMessages('ws-2', 'c1');

    expect(found?.firstQuestion).toBe('question');
    expect(empty?.firstQuestion).toBe('');
    expect(missing).toBeNull();
    expect((findFirst.mock.calls as [{ where: unknown }][])[0]?.[0].where).toEqual({
      id: 'c1',
      workspaceId: 'ws-1',
    });
  });
});

describe('MessagesRepository', () => {
  it('looks messages up by id and workspace', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const repository = new MessagesRepository({
      message: { findFirst },
    } as unknown as PrismaService);

    await expect(repository.findRef('ws-1', 'm1')).resolves.toBeNull();

    expect((findFirst.mock.calls as [{ where: unknown }][])[0]?.[0].where).toEqual({
      id: 'm1',
      workspaceId: 'ws-1',
    });
  });

  it.each([
    [1, true],
    [0, false],
  ])('with %i DOWN answers left the negative flag becomes %s', async (down, flag) => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      message: {
        update: jest.fn().mockResolvedValue({ id: 'm1' }),
        count: jest.fn().mockResolvedValue(down),
      },
      conversation: { update: jest.fn().mockResolvedValue({}) },
    };
    const repository = new MessagesRepository({
      $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
    } as unknown as PrismaService);

    await repository.setFeedback(
      'ws-1',
      { id: 'm1', role: 'ASSISTANT', conversationId: 'c1' },
      'NONE',
    );

    expect(tx.message.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'm1', workspaceId: 'ws-1' },
        data: { feedback: 'NONE' },
      }),
    );
    expect(tx.conversation.update).toHaveBeenCalledWith({
      where: { id: 'c1', workspaceId: 'ws-1' },
      data: { hasNegativeFeedback: flag },
    });
  });
});
