import { generatePublicKey } from '../../src/database/seed/public-key';
import { type Bot, type PrismaClient } from '../../src/generated/prisma/client';

export interface BotOverrides {
  name?: string;
  color?: string;
  allowedDomains?: string[];
  similarityThreshold?: number;
}

export function createBot(
  prisma: PrismaClient,
  workspaceId: string,
  overrides: BotOverrides = {},
): Promise<Bot> {
  return prisma.bot.create({
    data: {
      workspaceId,
      publicKey: generatePublicKey(),
      name: overrides.name ?? 'Test Bot',
      welcomeMessage: 'Hi! How can I help?',
      color: overrides.color ?? '#4F46E5',
      suggestedQuestions: ['What are your opening hours?'],
      allowedDomains: overrides.allowedDomains ?? ['localhost'],
      ...(overrides.similarityThreshold === undefined
        ? {}
        : { similarityThreshold: overrides.similarityThreshold }),
    },
  });
}
