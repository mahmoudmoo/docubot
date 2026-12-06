import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

import type { Feedback, MessageRole } from '../generated/prisma/client';
import type { MessageRecord } from './conversations.repository';

export interface MessageRef {
  id: string;
  role: MessageRole;
  conversationId: string;
}

/** Message access scoped to a workspace (`Message.workspaceId` is denormalised for this). */
@Injectable()
export class MessagesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The message if it belongs to the workspace, otherwise `null`. */
  findRef(workspaceId: string, id: string): Promise<MessageRef | null> {
    return this.prisma.message.findFirst({
      where: { id, workspaceId },
      select: { id: true, role: true, conversationId: true },
    });
  }

  /**
   * Stores the rating and recomputes the conversation's `hasNegativeFeedback` from its
   * messages (true while at least one is `DOWN`), so changing DOWN back to NONE clears the
   * flag unless another answer is still rated down. A per-conversation advisory lock
   * serialises concurrent ratings, otherwise two parallel requests could each count the
   * other's change as not yet committed and leave the flag stale.
   */
  setFeedback(workspaceId: string, ref: MessageRef, feedback: Feedback): Promise<MessageRecord> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`feedback:${ref.conversationId}`}))`;
      const message = await tx.message.update({
        where: { id: ref.id, workspaceId },
        data: { feedback },
        select: {
          id: true,
          conversationId: true,
          role: true,
          content: true,
          language: true,
          fallback: true,
          sources: true,
          feedback: true,
          createdAt: true,
        },
      });
      const down = await tx.message.count({
        where: { conversationId: ref.conversationId, workspaceId, feedback: 'DOWN' },
      });
      await tx.conversation.update({
        where: { id: ref.conversationId, workspaceId },
        data: { hasNegativeFeedback: down > 0 },
      });
      return message;
    });
  }
}
