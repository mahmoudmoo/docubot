import { Global, Module } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import {
  type AiProviders,
  createAiProviders,
  EMBEDDING_PROVIDER,
  LLM_PROVIDER,
} from './ai.providers';

const AI_PROVIDERS = Symbol('AI_PROVIDERS');

/**
 * Provides {@link EMBEDDING_PROVIDER} and {@link LLM_PROVIDER}, chosen by `AI_PROVIDER` in a
 * factory provider. Feature modules inject the tokens and never the concrete classes, so tests
 * and CI run on the fake provider without code changes.
 */
@Global()
@Module({
  providers: [
    {
      provide: AI_PROVIDERS,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): AiProviders =>
        createAiProviders({
          AI_PROVIDER: config.get('AI_PROVIDER'),
          GEMINI_API_KEY: config.get('GEMINI_API_KEY'),
          GEMINI_EMBEDDING_MODEL: config.get('GEMINI_EMBEDDING_MODEL'),
          GEMINI_CHAT_MODEL: config.get('GEMINI_CHAT_MODEL'),
        }),
    },
    {
      provide: EMBEDDING_PROVIDER,
      inject: [AI_PROVIDERS],
      useFactory: (providers: AiProviders) => providers.embedding,
    },
    {
      provide: LLM_PROVIDER,
      inject: [AI_PROVIDERS],
      useFactory: (providers: AiProviders) => providers.llm,
    },
  ],
  exports: [EMBEDDING_PROVIDER, LLM_PROVIDER],
})
export class AiModule {}
