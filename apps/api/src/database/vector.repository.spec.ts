import { EMBEDDING_DIMENSIONS } from '../ai/embedding-provider';
import { type PrismaClient } from '../generated/prisma/client';
import { MAX_SEARCH_RESULTS, toVectorLiteral, VectorRepository } from './vector.repository';

const vector = (value = 0.1): number[] => new Array<number>(EMBEDDING_DIMENSIONS).fill(value);

describe('toVectorLiteral', () => {
  it('serialises to pgvector text format', () => {
    const literal = toVectorLiteral(vector(0.5));

    expect(literal.startsWith('[0.5,0.5,')).toBe(true);
    expect(literal.endsWith(',0.5]')).toBe(true);
  });

  it('rejects a vector of the wrong dimension', () => {
    expect(() => toVectorLiteral([0.1, 0.2])).toThrow(RangeError);
  });

  it('rejects non-finite values', () => {
    const bad = vector();
    bad[3] = Number.NaN;

    expect(() => toVectorLiteral(bad)).toThrow('non-finite');
  });
});

describe('VectorRepository', () => {
  const executeRaw = jest.fn();
  const queryRaw = jest.fn();
  const transaction = jest.fn();
  const prisma = {
    $executeRaw: executeRaw,
    $queryRaw: queryRaw,
    $transaction: transaction,
  } as unknown as PrismaClient;
  const repository = new VectorRepository(prisma);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('insertChunks', () => {
    const chunk = {
      documentId: 'doc1',
      workspaceId: 'ws1',
      index: 0,
      content: 'Opening hours',
      tokenCount: 4,
      embedding: vector(),
    };

    it('does nothing for an empty list', async () => {
      await expect(repository.insertChunks([])).resolves.toEqual([]);
      expect(executeRaw).not.toHaveBeenCalled();
    });

    it('inserts all chunks in one statement and returns new cuid2 ids in order', async () => {
      executeRaw.mockResolvedValue(2);

      const ids = await repository.insertChunks([chunk, { ...chunk, index: 1 }]);

      expect(ids).toHaveLength(2);
      expect(new Set(ids).size).toBe(2);
      ids.forEach((id) => {
        expect(id).toMatch(/^[a-z0-9]{24}$/);
      });
      expect(executeRaw).toHaveBeenCalledTimes(1);
    });

    it('uses the given transaction client', async () => {
      const txExecuteRaw = jest.fn().mockResolvedValue(1);
      const tx = { $executeRaw: txExecuteRaw } as unknown as PrismaClient;

      await repository.insertChunks([chunk], tx);

      expect(txExecuteRaw).toHaveBeenCalledTimes(1);
      expect(executeRaw).not.toHaveBeenCalled();
    });

    it('rejects a malformed embedding before touching the database', async () => {
      await expect(repository.insertChunks([{ ...chunk, embedding: [1] }])).rejects.toThrow(
        RangeError,
      );
      expect(executeRaw).not.toHaveBeenCalled();
    });
  });

  describe('searchSimilar', () => {
    it('returns the query rows from a transaction that enables iterative HNSW scans', async () => {
      const rows = [{ chunkId: 'c1', documentId: 'd1', content: 'x', score: 0.9 }];
      transaction.mockResolvedValue([0, rows]);

      await expect(repository.searchSimilar('ws1', vector(), 5)).resolves.toBe(rows);
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(executeRaw).toHaveBeenCalledTimes(1);
      expect(queryRaw).toHaveBeenCalledTimes(1);
    });

    it('always filters by workspaceId', async () => {
      transaction.mockResolvedValue([0, []]);

      await repository.searchSimilar('ws-tenant-a', vector(), 3);

      const [strings, ...values] = queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).toContain('WHERE "workspaceId" = ?');
      expect(values).toContain('ws-tenant-a');
    });

    it.each([0, -1, 1.5, MAX_SEARCH_RESULTS + 1])('rejects k = %p', async (k) => {
      await expect(repository.searchSimilar('ws1', vector(), k)).rejects.toThrow(RangeError);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('rejects an empty workspace id', async () => {
      await expect(repository.searchSimilar('', vector(), 5)).rejects.toThrow('workspaceId');
    });

    it('rejects a malformed embedding', async () => {
      await expect(repository.searchSimilar('ws1', [0.1], 5)).rejects.toThrow(RangeError);
    });
  });
});
