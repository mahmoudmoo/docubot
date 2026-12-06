import { createAiProviders } from './ai.providers';
import { FakeAiProvider } from './fake-ai.provider';

// Only the fake branch is exercised here: test files never select a real provider
// (scripts/check-no-real-ai.mjs). GeminiEmbeddingProvider has its own spec with mocked HTTP.
describe('createAiProviders', () => {
  it('returns one deterministic fake provider for both roles with AI_PROVIDER=fake', () => {
    const { embedding, llm } = createAiProviders({
      AI_PROVIDER: 'fake',
      GEMINI_API_KEY: undefined,
      GEMINI_EMBEDDING_MODEL: 'gemini-embedding-001',
    });

    expect(embedding).toBeInstanceOf(FakeAiProvider);
    expect(embedding.name).toBe('fake');
    expect(llm).toBe(embedding);
  });
});
