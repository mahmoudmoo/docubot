import { Module } from '@nestjs/common';

import { ChatController } from './chat.controller';
import { ChatEngine } from './chat.engine';
import { ChatRepository } from './chat.repository';
import { ChatService } from './chat.service';
import { PromptBuilder } from './prompt-builder';

/** RAG chat: the reusable `ChatEngine` (also used by the public widget, DOC-17) and the Playground route. */
@Module({
  controllers: [ChatController],
  providers: [ChatEngine, ChatRepository, ChatService, PromptBuilder],
  exports: [ChatEngine],
})
export class ChatModule {}
