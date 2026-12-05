import { VectorRepository } from '../../src/database/vector.repository';
import { useTestDatabase } from '../db';
import { createChunk, createDocument, createWorkspace, unitVector } from '../factories';

describe('VectorRepository (integration)', () => {
  const db = useTestDatabase();
  const repository = (): VectorRepository => new VectorRepository(db.prisma);

  it('returns chunks ordered by cosine similarity with score = 1 - cosine distance', async () => {
    const workspace = await createWorkspace(db.prisma);
    const document = await createDocument(db.prisma, workspace.id);
    const far = await createChunk(db.prisma, document, { index: 0, embedding: unitVector(0, 1.2) });
    const exact = await createChunk(db.prisma, document, { index: 1, embedding: unitVector(0) });
    const near = await createChunk(db.prisma, document, {
      index: 2,
      embedding: unitVector(0, 0.3),
    });

    const results = await repository().searchSimilar(workspace.id, unitVector(0), 10);

    expect(results.map((result) => result.chunkId)).toEqual([exact, near, far]);
    expect(results[0]?.score).toBeCloseTo(1, 5);
    expect(results[1]?.score).toBeCloseTo(Math.cos(0.3), 5);
    expect(results[2]?.score).toBeCloseTo(Math.cos(1.2), 5);
    expect(results[0]?.documentId).toBe(document.id);
    expect(typeof results[0]?.content).toBe('string');
  });

  it('returns at most k results', async () => {
    const workspace = await createWorkspace(db.prisma);
    const document = await createDocument(db.prisma, workspace.id);
    for (let index = 0; index < 5; index++) {
      await createChunk(db.prisma, document, { index, embedding: unitVector(index) });
    }

    await expect(repository().searchSimilar(workspace.id, unitVector(0), 2)).resolves.toHaveLength(
      2,
    );
  });

  it("never returns another workspace's chunks, even when they match better", async () => {
    const tenantA = await createWorkspace(db.prisma);
    const tenantB = await createWorkspace(db.prisma);
    const documentA = await createDocument(db.prisma, tenantA.id);
    const documentB = await createDocument(db.prisma, tenantB.id);
    const chunkA = await createChunk(db.prisma, documentA, { embedding: unitVector(0, 1) });
    // Tenant B holds the exact match for the query.
    await createChunk(db.prisma, documentB, { embedding: unitVector(0) });
    await createChunk(db.prisma, documentB, { index: 1, embedding: unitVector(0, 0.1) });

    const results = await repository().searchSimilar(tenantA.id, unitVector(0), 10);

    expect(results.map((result) => result.chunkId)).toEqual([chunkA]);
    expect(results.every((result) => result.documentId === documentA.id)).toBe(true);
  });

  it('returns nothing for a workspace without chunks', async () => {
    const empty = await createWorkspace(db.prisma);
    const other = await createWorkspace(db.prisma);
    await createChunk(db.prisma, await createDocument(db.prisma, other.id));

    await expect(repository().searchSimilar(empty.id, unitVector(0), 5)).resolves.toEqual([]);
  });

  it('deletes a document’s chunks when the document is deleted (cascade)', async () => {
    const workspace = await createWorkspace(db.prisma);
    const deleted = await createDocument(db.prisma, workspace.id);
    const kept = await createDocument(db.prisma, workspace.id);
    await createChunk(db.prisma, deleted, { index: 0 });
    await createChunk(db.prisma, deleted, { index: 1 });
    const keptChunk = await createChunk(db.prisma, kept);

    await db.prisma.document.delete({ where: { id: deleted.id } });

    const remaining = await db.prisma.chunk.findMany({ select: { id: true } });
    expect(remaining).toEqual([{ id: keptChunk }]);
  });

  it('stores the embedding so it can be read back exactly', async () => {
    const workspace = await createWorkspace(db.prisma);
    const document = await createDocument(db.prisma, workspace.id);
    const id = await createChunk(db.prisma, document, { embedding: unitVector(7) });

    const [row] = await db.prisma.$queryRaw<{ embedding: string }[]>`
      SELECT embedding::text AS embedding FROM "Chunk" WHERE id = ${id}`;
    const values = JSON.parse(row?.embedding ?? '[]') as number[];

    expect(values).toEqual(unitVector(7));
  });
});
