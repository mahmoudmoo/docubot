import {
  type Bot,
  type Conversation,
  type ConversationStatus,
  type PrismaClient,
} from '../../src/generated/prisma/client';

export interface ConversationOverrides {
  number?: number;
  status?: ConversationStatus;
  lastMessageAt?: Date;
}

/**
 * Creates a conversation of `bot`. Without an explicit `number` it takes the workspace's next
 * one (max + 1, starting at 1001) — fine for sequential tests, not for concurrent writers.
 */
export async function createConversation(
  prisma: PrismaClient,
  bot: Pick<Bot, 'id' | 'workspaceId'>,
  overrides: ConversationOverrides = {},
): Promise<Conversation> {
  const { _max } = await prisma.conversation.aggregate({
    where: { workspaceId: bot.workspaceId },
    _max: { number: true },
  });
  return prisma.conversation.create({
    data: {
      workspaceId: bot.workspaceId,
      botId: bot.id,
      number: overrides.number ?? (_max.number ?? 1000) + 1,
      source: 'WIDGET',
      language: 'EN',
      status: overrides.status ?? 'ANSWERED',
      lastMessageAt: overrides.lastMessageAt ?? new Date(),
    },
  });
}
