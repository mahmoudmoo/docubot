import { Module } from '@nestjs/common';

import { ConversationsController } from './conversations.controller';
import { ConversationsRepository } from './conversations.repository';
import { ConversationsService } from './conversations.service';
import { MessagesRepository } from './messages.repository';

/** Conversation listing, transcripts and answer feedback (the chat engine writes the rows). */
@Module({
  controllers: [ConversationsController],
  providers: [ConversationsService, ConversationsRepository, MessagesRepository],
  exports: [ConversationsService],
})
export class ConversationsModule {}
