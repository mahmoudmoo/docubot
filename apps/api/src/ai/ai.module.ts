import { Global, Module } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import {
  type AiProvider,
  createAiProvider,
  EMBEDDING_PROVIDER,
  LLM_PROVIDER,
} from './ai.providers';

const AI_PROVIDER = Symbol('AI_PROVIDER');

/**
 * Provides {@link EMBEDDING_PROVIDER} and {@link LLM_PROVIDER}, both backed by one instance
 * chosen by `AI_PROVIDER`. Feature modules inject the tokens and never the concrete class,
 * so tests and CI run on the fake provider without code changes.
 */
@Global()
@Module({
  providers: [
    {
      provide: AI_PROVIDER,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): AiProvider =>
        createAiProvider(config.get('AI_PROVIDER')),
    },
    { provide: EMBEDDING_PROVIDER, useExisting: AI_PROVIDER },
    { provide: LLM_PROVIDER, useExisting: AI_PROVIDER },
  ],
  exports: [EMBEDDING_PROVIDER, LLM_PROVIDER],
})
export class AiModule {}
