import { createAiProvider } from './ai.providers';
import { EMBEDDING_DIMENSIONS } from './embedding-provider';
import { FakeAiProvider } from './fake-ai.provider';

describe('createAiProvider', () => {
  it('returns the deterministic fake provider for AI_PROVIDER=fake', () => {
    expect(createAiProvider('fake')).toBeInstanceOf(FakeAiProvider);
  });

  describe('gemini (pending DOC-11)', () => {
    const provider = createAiProvider('gemini');

    it('is not the fake provider and keeps the stored vector size', () => {
      expect(provider).not.toBeInstanceOf(FakeAiProvider);
      expect(provider.dimensions).toBe(EMBEDDING_DIMENSIONS);
    });

    it('fails on embed instead of returning fake data', async () => {
      await expect(provider.embed(['hello'])).rejects.toThrow(/DOC-11/);
    });

    it('fails on answer instead of returning fake data', async () => {
      const stream = provider.streamAnswer({ question: 'hi', context: [] });

      await expect(stream[Symbol.asyncIterator]().next()).rejects.toThrow(/DOC-11/);
    });
  });
});
