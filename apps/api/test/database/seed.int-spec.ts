import { verify } from 'argon2';

import { DEMO_CONVERSATIONS, DEMO_DOCUMENTS, DEMO_OWNER } from '../../prisma/seed/demo-data';
import { seedDemo } from '../../prisma/seed/seed-demo';
import { FakeAiProvider } from '../../src/ai/fake-ai.provider';
import { PUBLIC_KEY_PATTERN } from '../../src/database/seed/public-key';
import { VectorRepository } from '../../src/database/vector.repository';
import { useTestDatabase } from '../db';

// Generated per run: proves the password comes from the caller, not from the code.
const PASSWORD = `test-${Math.random().toString(36).slice(2)}-pw`;

describe('seedDemo (integration)', () => {
  const db = useTestDatabase();
  const run = (): ReturnType<typeof seedDemo> =>
    seedDemo({
      prisma: db.prisma,
      vectors: new VectorRepository(db.prisma),
      embedder: new FakeAiProvider(),
      ownerPassword: PASSWORD,
      now: new Date('2026-12-05T12:00:00Z'),
    });

  const counts = async (): Promise<number[]> =>
    Promise.all([
      db.prisma.user.count(),
      db.prisma.workspace.count(),
      db.prisma.bot.count(),
      db.prisma.document.count(),
      db.prisma.chunk.count(),
      db.prisma.conversation.count(),
      db.prisma.message.count(),
    ]);

  it('seeds the Smile Care demo workspace', async () => {
    await expect(run()).resolves.toEqual({ created: true });

    const owner = await db.prisma.user.findUniqueOrThrow({
      where: { email: DEMO_OWNER.email },
      include: { workspace: { include: { bot: true, documents: true } } },
    });
    expect(owner.passwordHash.startsWith('$argon2id$')).toBe(true);
    await expect(verify(owner.passwordHash, PASSWORD)).resolves.toBe(true);
    expect(owner.workspace?.name).toBe('Smile Care Dental Clinic');
    expect(owner.workspace?.bot).toMatchObject({
      name: 'Smile Assistant',
      color: '#4F46E5',
      allowedDomains: ['localhost'],
    });
    expect(owner.workspace?.bot?.publicKey).toMatch(PUBLIC_KEY_PATTERN);
    expect(owner.workspace?.documents.map((document) => document.name).sort()).toEqual(
      DEMO_DOCUMENTS.map((document) => document.name).sort(),
    );
  });

  it('stores chunks with embeddings that retrieval can find', async () => {
    await run();
    const workspace = await db.prisma.workspace.findFirstOrThrow();
    const documents = await db.prisma.document.findMany({
      include: { _count: { select: { chunks: true } } },
    });

    for (const document of documents) {
      expect(document.status).toBe('READY');
      expect(document.chunkCount).toBeGreaterThan(0);
      expect(document._count.chunks).toBe(document.chunkCount);
    }

    const [query] = await new FakeAiProvider().embed(['root canal molar price']);
    const [best] = await new VectorRepository(db.prisma).searchSimilar(
      workspace.id,
      query ?? [],
      3,
    );
    const bestDocument = documents.find((document) => document.id === best?.documentId);
    expect(bestDocument?.name).toBe('prices-2026.pdf');
  });

  it('seeds conversations #1038–#1042 with cited sources that point at real chunks', async () => {
    await run();

    const conversations = await db.prisma.conversation.findMany({
      orderBy: { lastMessageAt: 'desc' },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    expect(conversations.map((conversation) => conversation.number)).toEqual([
      1042, 1041, 1040, 1039, 1038,
    ]);

    const unanswered = conversations.find((conversation) => conversation.number === 1040);
    expect(unanswered).toMatchObject({ status: 'UNANSWERED', leadEmail: 'visitor@example.com' });
    expect(unanswered?.messages[1]).toMatchObject({ fallback: true, sources: [] });
    expect(conversations.find((c) => c.number === 1039)?.hasNegativeFeedback).toBe(true);

    for (const conversation of conversations) {
      expect(conversation.messages.map((message) => message.role)).toEqual(['USER', 'ASSISTANT']);
      const sources = conversation.messages[1]?.sources as {
        chunkId: string;
        documentName: string;
      }[];
      for (const source of sources) {
        const chunk = await db.prisma.chunk.findUniqueOrThrow({
          where: { id: source.chunkId },
          include: { document: true },
        });
        expect(chunk.document.name).toBe(source.documentName);
      }
    }
    expect(conversations).toHaveLength(DEMO_CONVERSATIONS.length);
  });

  it('is a no-op when run again', async () => {
    await run();
    const before = await counts();
    const bot = await db.prisma.bot.findFirstOrThrow();

    await expect(run()).resolves.toEqual({ created: false });

    await expect(counts()).resolves.toEqual(before);
    await expect(db.prisma.bot.findFirstOrThrow()).resolves.toMatchObject({
      publicKey: bot.publicKey,
    });
  });
});
