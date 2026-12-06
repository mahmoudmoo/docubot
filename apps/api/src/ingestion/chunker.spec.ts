import {
  chunkText,
  DEFAULT_MAX_CHUNK_CHARS,
  DEFAULT_OVERLAP_CHARS,
  estimateTokens,
  MIN_CHUNK_CHARS,
} from './chunker';

/** `count` distinct words (`w0 w1 …`) as one sentence. */
const words = (count: number, stem = 'w', from = 0): string =>
  Array.from({ length: count }, (_, i) => `${stem}${from + i}`).join(' ');

/** Every whitespace-separated token of `chunk` exists, whole, in `source`. */
function wordsAreWhole(chunk: string, source: Set<string>): boolean {
  return chunk.split(/\s+/).every((word) => source.has(word));
}

describe('chunkText', () => {
  it('uses ~800-token chunks with ~120 tokens of overlap by default', () => {
    expect(DEFAULT_MAX_CHUNK_CHARS).toBe(3200);
    expect(DEFAULT_OVERLAP_CHARS).toBe(480);
    expect(MIN_CHUNK_CHARS).toBe(40);
    expect(estimateTokens('a'.repeat(9))).toBe(3);
  });

  it('keeps a tiny document as one chunk, and returns nothing for blank text', () => {
    expect(chunkText('Open 9-5.')).toEqual([{ index: 0, content: 'Open 9-5.', tokenCount: 3 }]);
    expect(chunkText('  \n\n \r\n ')).toEqual([]);
  });

  it('packs short English paragraphs together into one chunk', () => {
    const text = 'We open at 9 AM.\r\n\r\nWe close at 5 PM.\n\n\nFridays are off.';

    expect(chunkText(text).map((chunk) => chunk.content)).toEqual([
      'We open at 9 AM.\n\nWe close at 5 PM.\n\nFridays are off.',
    ]);
  });

  it('splits at paragraph boundaries first and numbers chunks without gaps', () => {
    const paragraphs = [words(60, 'a'), words(60, 'b'), words(60, 'c')];
    const chunks = chunkText(paragraphs.join('\n\n'), { maxChars: 300, overlapChars: 0 });

    expect(chunks.map((chunk) => chunk.index)).toEqual([0, 1, 2]);
    expect(chunks.map((chunk) => chunk.content)).toEqual(paragraphs);
    for (const chunk of chunks) {
      expect(chunk.tokenCount).toBe(Math.ceil(chunk.content.length / 4));
    }
  });

  it('splits a long paragraph at sentence ends, including Arabic punctuation', () => {
    const sentences = [
      `${words(30, 'en')}.`,
      `${words(30, 'سؤال')}؟`,
      `${words(30, 'جملة')}۔`,
      `${words(30, 'بند')}،`,
      `${words(30, 'x')}!`,
    ];
    const chunks = chunkText(sentences.join(' '), { maxChars: 220, overlapChars: 0 });

    expect(chunks.map((chunk) => chunk.content)).toEqual(sentences);
  });

  it('handles mixed Arabic and English text without breaking words', () => {
    const text = Array.from(
      { length: 40 },
      (_, i) => `Cleaning ${i} costs 500 EGP. تنظيف الأسنان رقم ${i} بسعر ٥٠٠ جنيه.`,
    ).join('\n\n');
    const source = new Set(text.split(/\s+/));
    const chunks = chunkText(text, { maxChars: 400, overlapChars: 80 });

    expect(chunks.length).toBeGreaterThan(5);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(400);
      expect(wordsAreWhole(chunk.content, source)).toBe(true);
    }
    expect(chunks.some((chunk) => chunk.content.includes('تنظيف'))).toBe(true);
  });

  it('splits one very long paragraph at word boundaries, never inside a word', () => {
    const text = words(2000);
    const source = new Set(text.split(' '));
    const chunks = chunkText(text);

    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(DEFAULT_MAX_CHUNK_CHARS);
      expect(wordsAreWhole(chunk.content, source)).toBe(true);
    }
    // Nothing is lost: the last word is in the last chunk.
    expect(chunks.at(-1)?.content.endsWith('w1999')).toBe(true);
  });

  it('starts every chunk with the end of the previous one (overlap)', () => {
    const chunks = chunkText(words(2000));

    for (let i = 1; i < chunks.length; i++) {
      const previous = chunks.at(i - 1)?.content ?? '';
      const current = chunks.at(i)?.content ?? '';
      // The words are unique, so the next chunk's first word locates the overlap.
      const firstWord = current.slice(0, current.indexOf(' '));
      const overlap = previous.slice(previous.lastIndexOf(` ${firstWord} `) + 1);
      expect(current.startsWith(overlap)).toBe(true);
      expect(overlap.length).toBeGreaterThan(400);
      expect(overlap.length).toBeLessThanOrEqual(DEFAULT_OVERLAP_CHARS);
    }
  });

  it('cuts a single "word" longer than a chunk, since it cannot fit otherwise', () => {
    const chunks = chunkText('x'.repeat(250), { maxChars: 100, overlapChars: 20 });

    expect(chunks.map((chunk) => chunk.content.length)).toEqual([100, 100, 50]);
  });

  it('drops fragments under 40 characters when the document has other chunks', () => {
    const text = `${words(20, 'long')}\n\nPage 2`;
    const chunks = chunkText(text, { maxChars: 135, overlapChars: 0 });

    expect(chunks.map((chunk) => chunk.content)).toEqual([words(20, 'long')]);
  });

  describe('Markdown', () => {
    const markdown = [
      'Smile Care Dental Clinic, Abbas El Akkad St, Nasr City.',
      '# Prices',
      'Cleaning costs 500 EGP. Whitening costs 2000 EGP.',
      '## Fillings',
      words(150, 'f'),
      '```',
      '# not a heading inside code',
      '```',
      '## Empty section',
      '## مواعيد العمل',
      'من السبت إلى الخميس، من ١٠ صباحًا حتى ١٠ مساءً.',
    ].join('\n\n');

    it('starts a chunk at every heading and prefixes it with that heading', () => {
      const chunks = chunkText(markdown, { markdown: true, maxChars: 400, overlapChars: 60 });
      const contents = chunks.map((chunk) => chunk.content);

      expect(contents[0]).toBe('Smile Care Dental Clinic, Abbas El Akkad St, Nasr City.');
      expect(contents[1]).toBe('# Prices\n\nCleaning costs 500 EGP. Whitening costs 2000 EGP.');
      const fillings = contents.filter((content) => content.startsWith('## Fillings\n\n'));
      expect(fillings.length).toBeGreaterThan(1);
      expect(fillings.every((content) => content.length <= 400)).toBe(true);
      expect(contents.some((content) => content.includes('# not a heading inside code'))).toBe(
        true,
      );
      expect(contents.some((content) => content.startsWith('## Empty section'))).toBe(false);
      expect(contents.at(-1)).toMatch(/^## مواعيد العمل\n\nمن السبت/);
    });

    it('treats headings as plain text when the document is not Markdown', () => {
      const chunks = chunkText(markdown, { maxChars: 4000 });

      expect(chunks).toHaveLength(1);
      expect(chunks[0]?.content.startsWith('Smile Care')).toBe(true);
    });
  });
});
