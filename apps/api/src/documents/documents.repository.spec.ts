import { DocumentsRepository, type NewDocument } from './documents.repository';

import type { PrismaService } from '../database/prisma.service';

const draft = (name: string): NewDocument => ({
  name,
  type: 'TXT',
  status: 'PROCESSING',
  content: 'text',
  sizeBytes: 4,
  error: null,
});

function setup(existingNames: string[] = []) {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    document: {
      findMany: jest.fn().mockResolvedValue(existingNames.map((name) => ({ name }))),
      createManyAndReturn: jest.fn().mockResolvedValue([{ id: 'd1' }]),
    },
  };
  const document = {
    count: jest.fn().mockResolvedValue(3),
    findMany: jest.fn().mockResolvedValue([]),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const prisma = {
    document,
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  return {
    tx,
    document,
    repository: new DocumentsRepository(prisma as unknown as PrismaService),
  };
}

describe('DocumentsRepository', () => {
  it('counts and lists only the given workspace, never selecting content', async () => {
    const { document, repository } = setup();
    await expect(repository.count('ws-1')).resolves.toBe(3);
    expect(document.count).toHaveBeenCalledWith({ where: { workspaceId: 'ws-1' } });

    await repository.list('ws-1');
    await repository.list('ws-1', 'FAILED');
    const calls = document.findMany.mock.calls as [
      { where: unknown; select: Record<string, boolean>; orderBy: unknown },
    ][];
    expect(calls[0]?.[0].where).toEqual({ workspaceId: 'ws-1' });
    expect(calls[1]?.[0].where).toEqual({ workspaceId: 'ws-1', status: 'FAILED' });
    expect(calls[0]?.[0].select).not.toHaveProperty('content');
    expect(calls[0]?.[0].orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  });

  it('createWithinLimit: locks the workspace, resolves names and inserts', async () => {
    const { tx, repository } = setup(['faq.txt']);
    const resolveNames = jest.fn().mockReturnValue(['faq (2).txt']);

    await expect(
      repository.createWithinLimit('ws-1', [draft('faq.txt')], 20, resolveNames),
    ).resolves.toEqual([{ id: 'd1' }]);

    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(resolveNames).toHaveBeenCalledWith(['faq.txt']);
    expect(tx.document.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ name: 'faq (2).txt', workspaceId: 'ws-1' })],
      }),
    );
  });

  it('createWithinLimit: keeps the draft name when the resolver returns fewer names', async () => {
    const { tx, repository } = setup();
    await repository.createWithinLimit('ws-1', [draft('a.txt')], 20, () => []);
    expect(tx.document.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({ data: [expect.objectContaining({ name: 'a.txt' })] }),
    );
  });

  it('createWithinLimit: returns null without inserting when over the limit', async () => {
    const { tx, repository } = setup(['a', 'b']);
    await expect(
      repository.createWithinLimit('ws-1', [draft('c'), draft('d')], 3, () => []),
    ).resolves.toBeNull();
    expect(tx.document.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('markFailed: updates only the workspace documents', async () => {
    const { document, repository } = setup();
    await repository.markFailed('ws-1', ['d1'], 'ENQUEUE_FAILED');
    expect(document.updateMany).toHaveBeenCalledWith({
      where: { workspaceId: 'ws-1', id: { in: ['d1'] } },
      data: { status: 'FAILED', error: 'ENQUEUE_FAILED' },
    });
  });
});
