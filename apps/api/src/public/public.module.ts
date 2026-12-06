import { Module } from '@nestjs/common';

import { ChatModule } from '../chat/chat.module';
import { RateLimitModule } from '../common/throttler/rate-limit.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { BotOriginGuard } from './guards/bot-origin.guard';
import { WidgetRateLimitGuard } from './guards/widget-rate-limit.guard';
import { PublicController } from './public.controller';
import { PublicRepository } from './public.repository';
import { PublicService } from './public.service';

/** The public widget API (DOC-17): config, streamed chat and feedback for embedded bots. */
@Module({
  imports: [ChatModule, ConversationsModule, RateLimitModule],
  controllers: [PublicController],
  providers: [PublicService, PublicRepository, BotOriginGuard, WidgetRateLimitGuard],
})
export class PublicModule {}
