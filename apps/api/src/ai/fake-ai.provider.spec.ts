import { EMBEDDING_DIMENSIONS, EmbeddingError } from './embedding-provider';
import { FAKE_EMBEDDING_FAILURE_MARKER, FakeAiProvider } from './fake-ai.provider';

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

  it('fails with a non-retryable EmbeddingError when a text carries the failure marker', async () => {
    const failure = provider.embed(['ok', `text ${FAKE_EMBEDDING_FAILURE_MARKER}`]);

    await expect(failure).rejects.toBeInstanceOf(EmbeddingError);
    await expect(failure).rejects.toMatchObject({ retryable: false });
  });

  it('rejects with the abort reason when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort(new Error('timed out'));

    await expect(provider.embed(['ok'], { signal: controller.signal })).rejects.toThrow(
      'timed out',
    );
  });
});

describe('FakeAiProvider.streamAnswer', () => {
  const provider = new FakeAiProvider();
  const context = [
    {
      content: 'Root canal treatment costs 2500 EGP.',
      documentName: 'prices-2026.pdf',
      similarity: 0.91,
    },
    { content: 'We accept MedNet.', documentName: 'insurance-partners.pdf', similarity: 0.4 },
  ];

  const collect = async (stream: AsyncIterable<string>): Promise<string[]> => {
    const pieces: string[] = [];
    for await (const piece of stream) pieces.push(piece);
    return pieces;
  };

  it('streams an English answer built from the top chunk, word by word', async () => {
    const pieces = await collect(
      provider.streamAnswer({ question: 'How much is a root canal?', context }),
    );

    expect(pieces.join('')).toBe(
      'According to prices-2026.pdf: Root canal treatment costs 2500 EGP.',
    );
    expect(pieces).toHaveLength(9);
    expect(pieces.every((piece) => piece.trim().split(' ').length === 1)).toBe(true);
  });

  it('answers an Arabic question in Arabic', async () => {
    const answer = (
      await collect(provider.streamAnswer({ question: 'الحشو بكام؟', context }))
    ).join('');

    expect(answer).toBe('حسب prices-2026.pdf: Root canal treatment costs 2500 EGP.');
  });

  it('uses an explicit language over detection', async () => {
    const answer = (
      await collect(provider.streamAnswer({ question: 'price?', context, language: 'ar' }))
    ).join('');

    expect(answer.startsWith('حسب')).toBe(true);
  });

  it.each([
    ['What are your hours?', "I couldn't find that in the clinic's documents."],
    ['مواعيدكم إيه؟', 'معلش، مش لاقي الإجابة دي في مستندات العيادة.'],
  ])('falls back to a not-found answer without context (%s)', async (question, expected) => {
    const answer = (await collect(provider.streamAnswer({ question, context: [] }))).join('');

    expect(answer).toBe(expected);
  });

  it('is deterministic', async () => {
    const request = { question: 'root canal price', context };
    const first = await collect(provider.streamAnswer(request));
    const second = await collect(provider.streamAnswer(request));

    expect(second).toEqual(first);
  });
});
