import {
  type Conversation,
  type Message,
  type MessageRole,
  type Prisma,
  type PrismaClient,
} from '../../src/generated/prisma/client';

export interface MessageOverrides {
  role?: MessageRole;
  content?: string;
  sources?: Prisma.InputJsonValue;
}

export function createMessage(
  prisma: PrismaClient,
  conversation: Pick<Conversation, 'id' | 'workspaceId'>,
  overrides: MessageOverrides = {},
): Promise<Message> {
  return prisma.message.create({
    data: {
      conversationId: conversation.id,
      workspaceId: conversation.workspaceId,
      role: overrides.role ?? 'USER',
      content: overrides.content ?? 'What are your opening hours?',
      language: 'EN',
      sources: overrides.sources ?? [],
    },
  });
}
