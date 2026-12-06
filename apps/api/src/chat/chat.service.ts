import { Injectable } from '@nestjs/common';

import { type PlaygroundChatRequest } from '@docubot/shared';

import { ChatEngine, type ChatStream } from './chat.engine';

/**
 * Chat use cases of the dashboard. The Playground is the owner testing their own bot, so it
 * answers with the workspace's bot and adds retrieval details (`debug`) to the stream.
 */
@Injectable()
export class ChatService {
  constructor(private readonly engine: ChatEngine) {}

  /**
   * Starts a Playground answer for the authenticated owner's workspace.
   *
   * @throws NotFoundException when the conversation is not one of this workspace's.
   */
  playground(
    workspaceId: string,
    body: PlaygroundChatRequest,
    signal: AbortSignal,
  ): Promise<ChatStream> {
    return this.engine.answer({
      workspaceId,
      ...(body.conversationId === undefined ? {} : { conversationId: body.conversationId }),
      question: body.message,
      source: 'PLAYGROUND',
      debug: true,
      signal,
    });
  }
}
