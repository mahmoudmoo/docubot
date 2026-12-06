import { createAiProviders } from './ai.providers';
import { FakeAiProvider } from './fake-ai.provider';

// Only the fake branch is exercised here: test files never select a real provider
// (scripts/check-no-real-ai.mjs). The Gemini providers have their own specs with mocked HTTP.
describe('createAiProviders', () => {
  it('returns one deterministic fake provider for both roles with AI_PROVIDER=fake', () => {
    const { embedding, llm } = createAiProviders({
      AI_PROVIDER: 'fake',
      GEMINI_API_KEY: undefined,
      GEMINI_EMBEDDING_MODEL: 'gemini-embedding-001',
      GEMINI_CHAT_MODEL: 'gemini-3.5-flash-lite',
    });

    expect(embedding).toBeInstanceOf(FakeAiProvider);
    expect(embedding.name).toBe('fake');
    expect(llm).toBe(embedding);
  });
});
