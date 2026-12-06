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
    updateManyAndReturn: jest.fn().mockResolvedValue([{ id: 'd1' }]),
    deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    findFirst: jest.fn().mockResolvedValue({ id: 'd1' }),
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

  it('delete: filters by id and workspace in the same statement', async () => {
    const { document, repository } = setup();
    await expect(repository.delete('ws-1', 'd1')).resolves.toBe(true);
    expect(document.deleteMany).toHaveBeenCalledWith({ where: { id: 'd1', workspaceId: 'ws-1' } });

    document.deleteMany.mockResolvedValueOnce({ count: 0 });
    await expect(repository.delete('ws-2', 'd1')).resolves.toBe(false);
  });

  it('startReindex: flips a non-processing document of the workspace to PROCESSING', async () => {
    const { document, repository } = setup();
    await expect(repository.startReindex('ws-1', 'd1')).resolves.toBe('started');
    expect(document.updateMany).toHaveBeenCalledWith({
      where: { id: 'd1', workspaceId: 'ws-1', status: { not: 'PROCESSING' } },
      data: { status: 'PROCESSING', error: null },
    });
    expect(document.findFirst).not.toHaveBeenCalled();
  });

  it('startReindex: tells a busy document from a missing one', async () => {
    const { document, repository } = setup();
    document.updateMany.mockResolvedValue({ count: 0 });
    await expect(repository.startReindex('ws-1', 'd1')).resolves.toBe('busy');
    expect(document.findFirst).toHaveBeenCalledWith({
      where: { id: 'd1', workspaceId: 'ws-1' },
      select: { id: true },
    });

    document.findFirst.mockResolvedValueOnce(null);
    await expect(repository.startReindex('ws-1', 'x')).resolves.toBe('missing');
  });

  it('startReindexReady: flips only the READY documents of the workspace, never content', async () => {
    const { document, repository } = setup();
    await expect(repository.startReindexReady('ws-1')).resolves.toEqual([{ id: 'd1' }]);
    const [args] = document.updateManyAndReturn.mock.calls[0] as [Record<string, unknown>];
    expect(args).toMatchObject({
      where: { workspaceId: 'ws-1', status: 'READY' },
      data: { status: 'PROCESSING', error: null },
    });
    expect(args.select).not.toHaveProperty('content');
  });

  it('find: is scoped to the workspace', async () => {
    const { document, repository } = setup();
    await repository.find('ws-1', 'd1');
    expect(document.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'd1', workspaceId: 'ws-1' } }),
    );
  });
});
