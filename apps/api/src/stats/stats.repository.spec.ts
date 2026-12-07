import { StatsRepository } from './stats.repository';

const since = new Date('2026-12-01T00:00:00Z');

function setup() {
  const prisma = {
    $queryRaw: jest.fn(),
    document: { aggregate: jest.fn() },
    message: { findMany: jest.fn() },
    conversation: { findMany: jest.fn() },
  };
  return { prisma, repo: new StatsRepository(prisma as never) };
}

describe('StatsRepository', () => {
  it('converts the bigint counters of the conversation aggregate', async () => {
    const { prisma, repo } = setup();
    prisma.$queryRaw.mockResolvedValue([
      { current: 3n, previous: 2n, unanswered: 1n, withLead: 1n },
    ]);

    await expect(repo.conversationAggregates('ws', since, since)).resolves.toEqual({
      current: 3,
      previous: 2,
      unanswered: 1,
      unansweredWithLead: 1,
    });
  });

  it('falls back to zeros when a raw aggregate returns no row', async () => {
    const { prisma, repo } = setup();
    prisma.$queryRaw.mockResolvedValue([]);

    await expect(repo.conversationAggregates('ws', since, since)).resolves.toEqual({
      current: 0,
      previous: 0,
      unanswered: 0,
      unansweredWithLead: 0,
    });
    await expect(repo.answerAggregates('ws', since)).resolves.toEqual({
      answered: 0,
      fromDocuments: 0,
    });
  });

  it('converts the answer aggregate', async () => {
    const { prisma, repo } = setup();
    prisma.$queryRaw.mockResolvedValue([{ answered: 4n, fromDocuments: 3n }]);

    await expect(repo.answerAggregates('ws', since)).resolves.toEqual({
      answered: 4,
      fromDocuments: 3,
    });
  });

  it('counts only READY documents of the workspace', async () => {
    const { prisma, repo } = setup();
    prisma.document.aggregate.mockResolvedValue({
      _count: { _all: 2 },
      _sum: { chunkCount: null },
    });

    await expect(repo.documentTotals('ws')).resolves.toEqual({ documents: 2, chunks: 0 });
    expect(prisma.document.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: 'ws', status: 'READY' } }),
    );
  });

  it('scans visitor messages of the workspace inside the window', async () => {
    const { prisma, repo } = setup();
    prisma.message.findMany.mockResolvedValue([]);

    await repo.visitorQuestions('ws', since);

    expect(prisma.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workspaceId: 'ws', role: 'USER', createdAt: { gte: since } },
        take: 5000,
      }),
    );
  });

  it('maps unanswered conversations to attention rows', async () => {
    const { prisma, repo } = setup();
    prisma.conversation.findMany.mockResolvedValue([
      { id: 'c1', leadEmail: 'a@b.example', messages: [{ content: 'Q1' }] },
      { id: 'c2', leadEmail: null, messages: [] },
    ]);

    await expect(repo.attention('ws', since)).resolves.toEqual([
      { conversationId: 'c1', question: 'Q1', hasLead: true },
      { conversationId: 'c2', question: '', hasLead: false },
    ]);
    expect(prisma.conversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workspaceId: 'ws', status: 'UNANSWERED', createdAt: { gte: since } },
        take: 3,
      }),
    );
  });
});
