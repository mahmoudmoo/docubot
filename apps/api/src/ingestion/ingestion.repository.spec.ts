import { IngestionRepository } from './ingestion.repository';

import type { PrismaService } from '../database/prisma.service';
import type { VectorRepository } from '../database/vector.repository';

const REF = { id: 'doc-1', workspaceId: 'ws-1' };
const CHUNK = { index: 0, content: 'text', tokenCount: 1, embedding: [0.1] };

function setup(updated = 1) {
  const tx = {
    document: { updateMany: jest.fn().mockResolvedValue({ count: updated }) },
    chunk: { deleteMany: jest.fn().mockResolvedValue({ count: 3 }) },
  };
  const document = {
    findUnique: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    updateMany: jest.fn().mockResolvedValue({ count: updated }),
  };
  const prisma = {
    document,
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const vectors = { insertChunks: jest.fn().mockResolvedValue(['c1']) };
  const repository = new IngestionRepository(
    prisma as unknown as PrismaService,
    vectors as unknown as VectorRepository,
  );
  return { repository, tx, document, vectors };
}

describe('IngestionRepository', () => {
  it('loads a document by id with its workspace and text', async () => {
    const { repository, document } = setup();

    await repository.findDocument('doc-1');

    expect(document.findUnique).toHaveBeenCalledWith({
      where: { id: 'doc-1' },
      select: { id: true, workspaceId: true, type: true, status: true, content: true },
    });
  });

  it('marks READY, deletes old chunks and inserts new ones in one transaction, scoped to the workspace', async () => {
    const { repository, tx, vectors } = setup();

    await expect(repository.replaceChunks(REF, [CHUNK])).resolves.toBe(true);

    expect(tx.document.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1', workspaceId: 'ws-1', status: 'PROCESSING' },
      data: { status: 'READY', chunkCount: 1, error: null },
    });
    expect(tx.chunk.deleteMany).toHaveBeenCalledWith({
      where: { documentId: 'doc-1', workspaceId: 'ws-1' },
    });
    expect(vectors.insertChunks).toHaveBeenCalledWith(
      [{ ...CHUNK, documentId: 'doc-1', workspaceId: 'ws-1' }],
      tx,
    );
  });

  it('writes nothing when the document is no longer PROCESSING', async () => {
    const { repository, tx, vectors } = setup(0);

    await expect(repository.replaceChunks(REF, [CHUNK])).resolves.toBe(false);
    expect(tx.chunk.deleteMany).not.toHaveBeenCalled();
    expect(vectors.insertChunks).not.toHaveBeenCalled();
  });

  it('marks only a PROCESSING document of the workspace FAILED', async () => {
    const { repository, document } = setup();

    await expect(repository.markFailed(REF, 'TIMEOUT')).resolves.toBe(true);
    expect(document.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1', workspaceId: 'ws-1', status: 'PROCESSING' },
      data: { status: 'FAILED', error: 'TIMEOUT' },
    });
  });

  it('fails stale PROCESSING documents and returns their ids', async () => {
    const { repository, document } = setup();
    const before = new Date('2026-12-06T10:00:00Z');

    await expect(repository.failStale(before, 'TIMEOUT')).resolves.toEqual([]);
    expect(document.updateMany).not.toHaveBeenCalled();

    document.findMany.mockResolvedValue([{ id: 'd1' }, { id: 'd2' }]);
    await expect(repository.failStale(before, 'TIMEOUT')).resolves.toEqual(['d1', 'd2']);
    expect(document.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['d1', 'd2'] }, status: 'PROCESSING', updatedAt: { lt: before } },
      data: { status: 'FAILED', error: 'TIMEOUT' },
    });
  });

  it('tells whether recent documents are still PROCESSING', async () => {
    const { repository, document } = setup();
    const since = new Date('2026-12-06T10:00:00Z');

    await expect(repository.hasProcessingSince(since)).resolves.toBe(false);
    document.findFirst.mockResolvedValue({ id: 'd1' });
    await expect(repository.hasProcessingSince(since)).resolves.toBe(true);
    expect(document.findFirst).toHaveBeenCalledWith({
      where: { status: 'PROCESSING', updatedAt: { gte: since } },
      select: { id: true },
    });
  });
});
