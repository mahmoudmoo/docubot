import { DEFAULT_SIMILARITY_THRESHOLD } from '@docubot/shared';

import {
  createBot,
  createChunk,
  createConversation,
  createDocument,
  createMessage,
  createUser,
  createWorkspace,
} from '.';
import { useTestDatabase } from '../db';

describe('test factories (integration)', () => {
  const db = useTestDatabase();

  it('create valid, related entities that satisfy every constraint', async () => {
    const user = await createUser(db.prisma);
    const workspace = await createWorkspace(db.prisma, { ownerId: user.id });
    const document = await createDocument(db.prisma, workspace.id);
    const chunkId = await createChunk(db.prisma, document);
    const bot = await createBot(db.prisma, workspace.id);
    const conversation = await createConversation(db.prisma, bot);
    const message = await createMessage(db.prisma, conversation);

    expect(user.email).toMatch(/^user-\d+@test\.example$/);
    expect(workspace).toMatchObject({
      ownerId: user.id,
      defaultLanguage: 'AUTO',
      fallbackMode: 'ASK_EMAIL',
    });
    expect(document).toMatchObject({ workspaceId: workspace.id, status: 'READY', chunkCount: 0 });
    await expect(db.prisma.chunk.findUnique({ where: { id: chunkId } })).resolves.toMatchObject({
      documentId: document.id,
      workspaceId: workspace.id,
    });
    // The Prisma column default (migration bot_similarity_threshold_0_6) matches the shared constant.
    expect(bot).toMatchObject({
      workspaceId: workspace.id,
      similarityThreshold: DEFAULT_SIMILARITY_THRESHOLD,
    });
    expect(conversation).toMatchObject({ workspaceId: workspace.id, botId: bot.id, number: 1001 });
    expect(message).toMatchObject({
      conversationId: conversation.id,
      feedback: 'NONE',
      sources: [],
    });
  });

  it('give every entity unique values and numbers conversations per workspace', async () => {
    const [first, second] = await Promise.all([createUser(db.prisma), createUser(db.prisma)]);
    expect(first.email).not.toBe(second.email);

    const bot = await createBot(db.prisma, (await createWorkspace(db.prisma)).id);
    const otherBot = await createBot(db.prisma, (await createWorkspace(db.prisma)).id);
    const one = await createConversation(db.prisma, bot);
    const two = await createConversation(db.prisma, bot);
    const otherOne = await createConversation(db.prisma, otherBot);

    expect([one.number, two.number, otherOne.number]).toEqual([1001, 1002, 1001]);
  });
});
