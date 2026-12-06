import { createAiProviders } from './ai.providers';
import { FakeAiProvider } from './fake-ai.provider';
import { GeminiEmbeddingProvider } from './gemini-embedding.provider';

const MODEL = 'gemini-embedding-001';

describe('createAiProviders', () => {
  it('returns one deterministic fake provider for both roles with AI_PROVIDER=fake', () => {
    const { embedding, llm } = createAiProviders({
      AI_PROVIDER: 'fake',
      GEMINI_API_KEY: undefined,
      GEMINI_EMBEDDING_MODEL: MODEL,
    });

    expect(embedding).toBeInstanceOf(FakeAiProvider);
    expect(llm).toBe(embedding);
  });

  describe('gemini', () => {
    const { embedding, llm } = createAiProviders({
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'test-key-not-real',
      GEMINI_EMBEDDING_MODEL: MODEL,
    });

    it('embeds with the Gemini provider', () => {
      expect(embedding).toBeInstanceOf(GeminiEmbeddingProvider);
      expect(embedding.name).toBe('gemini');
    });

    it('fails on answer instead of returning fake data (DOC-13)', async () => {
      const stream = llm.streamAnswer({ question: 'hi', context: [] });

      await expect(stream[Symbol.asyncIterator]().next()).rejects.toThrow(/DOC-13/);
    });
  });

  it('refuses gemini without an API key', () => {
    expect(() =>
      createAiProviders({
        AI_PROVIDER: 'gemini',
        GEMINI_API_KEY: undefined,
        GEMINI_EMBEDDING_MODEL: MODEL,
      }),
    ).toThrow(/GEMINI_API_KEY/);
  });
});
