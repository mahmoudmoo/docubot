import { EMBEDDING_DIMENSIONS, type EmbeddingProvider } from './embedding-provider';
import { FakeAiProvider } from './fake-ai.provider';

import type { AiProviderName } from '../config/env.schema';
import type { LlmProvider } from './llm-provider';

/** Injection token for the {@link EmbeddingProvider} selected by `AI_PROVIDER`. */
export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');
/** Injection token for the {@link LlmProvider} selected by `AI_PROVIDER`. */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export type AiProvider = EmbeddingProvider & LlmProvider;

const GEMINI_PENDING = 'AI_PROVIDER=gemini is not available yet (DOC-11); use AI_PROVIDER=fake';

/**
 * Placeholder for the Gemini provider until DOC-11 adds it. It fails on use rather than at
 * boot so a production deploy (which must set `AI_PROVIDER=gemini`) still starts and serves
 * every non-AI endpoint.
 */
class PendingGeminiProvider implements AiProvider {
  readonly dimensions = EMBEDDING_DIMENSIONS;

  embed(): Promise<number[][]> {
    return Promise.reject(new Error(GEMINI_PENDING));
  }

  // eslint-disable-next-line require-yield -- fails before producing any piece by design.
  async *streamAnswer(): AsyncGenerator<string> {
    await Promise.reject(new Error(GEMINI_PENDING));
  }
}

/** Builds the AI provider named by the validated `AI_PROVIDER` env variable. */
export function createAiProvider(name: AiProviderName): AiProvider {
  // TODO(DOC-11): return the real Gemini provider.
  return name === 'fake' ? new FakeAiProvider() : new PendingGeminiProvider();
}
