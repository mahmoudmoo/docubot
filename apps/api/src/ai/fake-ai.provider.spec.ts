import { EMBEDDING_DIMENSIONS } from './embedding-provider';
import { FakeAiProvider } from './fake-ai.provider';

const cosine = (a: number[], b: number[]): number =>
  a.reduce((sum, value, i) => sum + value * (b.at(i) ?? 0), 0);

describe('FakeAiProvider', () => {
  const provider = new FakeAiProvider();

  it('returns one unit-length vector of the configured dimension per text', async () => {
    const [first, second] = await provider.embed(['Opening hours', 'مواعيد العيادة']);

    for (const vector of [first, second]) {
      expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
      expect(Math.hypot(...(vector ?? []))).toBeCloseTo(1, 10);
    }
    expect(provider.dimensions).toBe(EMBEDDING_DIMENSIONS);
  });

  it('is deterministic and case-insensitive', async () => {
    const [a, b, c] = await provider.embed([
      'Root canal price',
      'root CANAL price',
      'Root canal price',
    ]);

    expect(a).toEqual(b);
    expect(a).toEqual(c);
  });

  it('scores texts that share words higher than unrelated texts', async () => {
    const [query, related, unrelated] = await provider.embed([
      'how much is a root canal',
      'Root canal treatment costs 2500 EGP',
      'We accept MedNet and AXA insurance',
    ]);

    expect(cosine(query ?? [], related ?? [])).toBeGreaterThan(
      cosine(query ?? [], unrelated ?? []),
    );
  });

  it('gives text without words a fixed unit vector instead of a zero vector', async () => {
    const [empty, punctuation] = await provider.embed(['', '?!']);

    expect(empty).toEqual(punctuation);
    expect(empty?.[0]).toBe(1);
  });

  it('returns an empty list for no input', async () => {
    await expect(provider.embed([])).resolves.toEqual([]);
  });
});
