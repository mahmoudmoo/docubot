import { chunkText, estimateTokens } from './chunk-text';

describe('estimateTokens', () => {
  it('estimates about four characters per token, rounding up', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });
});

describe('chunkText', () => {
  it('returns no chunks for blank text', () => {
    expect(chunkText('  \n\n \r\n ')).toEqual([]);
  });

  it('packs short paragraphs into one chunk', () => {
    const chunks = chunkText('First paragraph.\r\n\r\nSecond paragraph.', 100);

    expect(chunks).toEqual([
      {
        content: 'First paragraph.\n\nSecond paragraph.',
        tokenCount: estimateTokens('First paragraph.\n\nSecond paragraph.'),
      },
    ]);
  });

  it('starts a new chunk when the next paragraph would exceed the limit', () => {
    const chunks = chunkText('aaaa aaaa\n\nbbbb bbbb\n\ncccc', 20);

    expect(chunks.map((chunk) => chunk.content)).toEqual(['aaaa aaaa\n\nbbbb bbbb', 'cccc']);
  });

  it('splits a paragraph longer than the limit at word boundaries', () => {
    const chunks = chunkText('one two three four five six', 10);

    expect(chunks.map((chunk) => chunk.content)).toEqual(['one two', 'three four', 'five six']);
    expect(chunks.every((chunk) => chunk.content.length <= 10)).toBe(true);
  });

  it('hard-cuts a single word longer than the limit', () => {
    const chunks = chunkText('abcdefghijkl', 5);

    expect(chunks.map((chunk) => chunk.content)).toEqual(['abcde', 'fghij', 'kl']);
  });

  it('keeps Arabic text intact', () => {
    const [chunk] = chunkText('مواعيد العيادة من السبت للخميس.');

    expect(chunk?.content).toBe('مواعيد العيادة من السبت للخميس.');
  });
});
