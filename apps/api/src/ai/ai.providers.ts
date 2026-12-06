import { FakeAiProvider } from './fake-ai.provider';
import { GeminiChatProvider } from './gemini-chat.provider';
import { GeminiEmbeddingProvider } from './gemini-embedding.provider';

import type { Env } from '../config/env.schema';
import type { EmbeddingProvider } from './embedding-provider';
import type { LlmProvider } from './llm-provider';

/** Injection token for the {@link EmbeddingProvider} selected by `AI_PROVIDER`. */
export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');
/** Injection token for the {@link LlmProvider} selected by `AI_PROVIDER`. */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export interface AiProviders {
  embedding: EmbeddingProvider;
  llm: LlmProvider;
}

export type AiProviderEnv = Pick<
  Env,
  'AI_PROVIDER' | 'GEMINI_API_KEY' | 'GEMINI_EMBEDDING_MODEL' | 'GEMINI_CHAT_MODEL'
>;

/**
 * Builds the AI providers named by the validated `AI_PROVIDER` env variable.
 *
 * @throws Error for `gemini` without `GEMINI_API_KEY` (the env schema already rejects that at boot).
 */
export function createAiProviders(env: AiProviderEnv): AiProviders {
  if (env.AI_PROVIDER === 'fake') {
    const fake = new FakeAiProvider();
    return { embedding: fake, llm: fake };
  }
  if (env.GEMINI_API_KEY === undefined) {
    throw new Error('GEMINI_API_KEY is required when AI_PROVIDER=gemini');
  }
  return {
    embedding: new GeminiEmbeddingProvider({
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_EMBEDDING_MODEL,
    }),
    llm: new GeminiChatProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_CHAT_MODEL }),
  };
}
