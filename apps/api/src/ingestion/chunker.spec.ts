import {
  chunkText,
  DEFAULT_MAX_CHUNK_CHARS,
  DEFAULT_OVERLAP_CHARS,
  estimateTokens,
  isTitleLine,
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
  it('uses ~250-token chunks with 15 % overlap by default', () => {
    expect(DEFAULT_MAX_CHUNK_CHARS).toBe(1000);
    expect(DEFAULT_OVERLAP_CHARS).toBe(150);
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
      expect(overlap.length).toBeGreaterThan(100);
      expect(overlap.length).toBeLessThanOrEqual(DEFAULT_OVERLAP_CHARS);
    }
  });

  it('cuts a single "word" longer than a chunk, since it cannot fit otherwise', () => {
    const chunks = chunkText('x'.repeat(250), { maxChars: 100, overlapChars: 20 });

    expect(chunks.map((chunk) => chunk.content.length)).toEqual([100, 100, 50]);
  });

  it('joins a fragment under 40 characters to the topic before it in the same script', () => {
    const text = `${words(20, 'long')}\n\nPage 2`;

    expect(chunkText(text).map((chunk) => chunk.content)).toEqual([
      `${words(20, 'long')}\n\nPage 2`,
    ]);
  });

  it('drops a lone line under 40 characters when nothing of its script is next to it', () => {
    const arabic = 'عيادة سمايل كير لطب الأسنان في مدينة نصر بالقاهرة.';
    const chunks = chunkText(`${arabic}\n\nPage 2`);

    expect(chunks.map((chunk) => chunk.content)).toEqual([arabic]);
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

    it('does not prefix chunks with `#` lines when the document is not Markdown', () => {
      const chunks = chunkText(markdown, { maxChars: 400, overlapChars: 0 });

      expect(chunks.length).toBeGreaterThan(2);
      for (const { content } of chunks) {
        expect(markdown.includes(content)).toBe(true);
      }
    });
  });

  describe('topic-focused chunks (DOC-27)', () => {
    /** The shape of the owner's production file: EN sections, then the same in Arabic. */
    const clinic = [
      'Smile Care Dental Clinic',
      'Opening hours\nSaturday to Thursday from 10 AM to 10 PM. Friday from 2 PM to 10 PM.',
      'Location\n15 Abbas El Akkad Street, Nasr City, Cairo, second floor.',
      'Prices\nCheck-up: 300 EGP. Scaling and polishing: 500 EGP. Teeth whitening: 2,000 EGP.',
      'Booking\nBook by phone or WhatsApp on 0100 000 0000, or through the chat on our website.',
      'مواعيد العمل\nمن السبت للخميس من 10 الصبح لـ 10 بالليل، والجمعة من 2 الضهر لـ 10 بالليل.',
      'العنوان\n15 شارع عباس العقاد، مدينة نصر، القاهرة، الدور التاني.',
      'الأسعار\nالكشف بـ 300 جنيه، والتنظيف بـ 500 جنيه، وتبييض الأسنان بـ 2000 جنيه.',
      'الحجز\nاحجز بالتليفون أو واتساب على 0100 000 0000 أو من الشات على موقعنا.',
    ].join('\n\n');

    it('gives each section of a short bilingual file its own chunk', () => {
      const contents = chunkText(clinic).map((chunk) => chunk.content);

      // The old chunker packed the whole ~900-character file into one chunk.
      expect(contents).toHaveLength(8);
      expect(contents[0]).toBe(
        'Smile Care Dental Clinic\n\nOpening hours\nSaturday to Thursday from 10 AM to 10 PM. Friday from 2 PM to 10 PM.',
      );
      expect(contents[2]).toMatch(/^Prices\nCheck-up: 300 EGP/);
      expect(contents[4]).toMatch(/^مواعيد العمل\n/);
      expect(contents[6]).toMatch(/^الأسعار\nالكشف بـ 300 جنيه/);
    });

    it('never puts Arabic and English sections in one chunk', () => {
      for (const { content } of chunkText(clinic)) {
        const arabic = /\p{Script=Arabic}/u.test(content);
        const latin = /\p{Script=Latin}/u.test(content);
        expect(arabic && latin).toBe(false);
      }
    });

    it('splits a bilingual paragraph into its English and Arabic lines', () => {
      const text =
        'How to book\nYou can book by phone, by WhatsApp, or through the chat on our website.\n' +
        'تقدر تحجز بالتليفون أو واتساب أو من الشات على الموقع.\n+20 100 000 0004';

      expect(chunkText(text).map((chunk) => chunk.content)).toEqual([
        'How to book\nYou can book by phone, by WhatsApp, or through the chat on our website.',
        'تقدر تحجز بالتليفون أو واتساب أو من الشات على الموقع.\n+20 100 000 0004',
      ]);
    });

    it('joins a heading on its own paragraph to the paragraph after it, once', () => {
      const text = [
        'Opening hours',
        'Saturday to Thursday 10 AM – 10 PM',
        'Location',
        'Abbas El Akkad Street, Nasr City, Cairo.',
      ].join('\n\n');

      expect(chunkText(text).map((chunk) => chunk.content)).toEqual([
        'Opening hours\n\nSaturday to Thursday 10 AM – 10 PM',
        'Location\n\nAbbas El Akkad Street, Nasr City, Cairo.',
      ]);
    });

    it('keeps packing paragraphs of one topic until the next heading', () => {
      const text = [
        'Cancellation policy',
        'Cancel at least 24 hours before your appointment, free of charge.',
        'Later cancellations are charged 100 EGP, deducted from your next visit.',
        'Insurance:\nWe work with MedNet, GlobeMed, AXA and Allianz.',
      ].join('\n\n');

      expect(chunkText(text).map((chunk) => chunk.content)).toEqual([
        'Cancellation policy\n\nCancel at least 24 hours before your appointment, free of charge.\n\n' +
          'Later cancellations are charged 100 EGP, deducted from your next visit.',
        'Insurance:\nWe work with MedNet, GlobeMed, AXA and Allianz.',
      ]);
    });

    it('keeps a short section with its heading, and a doc of short sections whole', () => {
      const text = 'Location\nNasr City.\n\nمواعيد العمل\nالسبت ١٠-١٠';

      expect(chunkText(text).map((chunk) => chunk.content)).toEqual([
        'Location\nNasr City.',
        'مواعيد العمل\nالسبت ١٠-١٠',
      ]);
    });
  });

  describe('FAQ entries and short texts (DOC-29)', () => {
    const contents = (text: string) => chunkText(text).map((chunk) => chunk.content);

    it.each([
      ['an Arabic question with a numeric answer', 'Q: الكشف بكام ؟\nA: 300'],
      ['an Arabic question with an English answer', 'Q: الكشف بكام\nA: 300 EGP'],
      ['an English question with an Arabic answer', 'Q: Price?\nA: ٣٠٠ جنيه'],
      ['a short Arabic FAQ', 'Q: الكشف بكام\nA: الكشف بـ 300 جنيه'],
      ['a short English FAQ', 'Q: Price?\nA: 300 EGP'],
    ])('keeps %s as one chunk', (_name, text) => {
      expect(contents(text)).toEqual([text]);
    });

    it('never splits a question from its answer, even when each is long enough alone', () => {
      const text =
        'Q: هل عندكم خدمة تبييض الأسنان بالليزر في العيادة؟\n' +
        'A: Yes, laser whitening takes one hour and costs 800 EGP.';

      expect(contents(text)).toEqual([text]);
    });

    it('keeps a multi-line question and a multi-paragraph answer together', () => {
      const text =
        'Q: Do you work on Fridays?\nAnd on holidays?\n\nA: Fridays no.\n\nHolidays yes.';

      expect(contents(text)).toEqual([text]);
    });

    it('gives every Q/A pair of an FAQ document its own chunk', () => {
      const intro = `${words(12, 'intro')}.`;
      const first = 'Q: How do I book?\nA: Call 0100 000 0000.';
      const second = 'Q: الكشف بكام؟\nA: 300';

      expect(contents(`${intro}\n\n${first}\n\n${second}`)).toEqual([intro, first, second]);
    });

    it('treats a question without an answer as an ordinary paragraph', () => {
      const unanswered = `Q: ${words(10, 'open')}`;
      const pair = 'Q: How do I book?\nA: Call 0100 000 0000.';

      expect(contents(`${unanswered}\n\n${pair}`)).toEqual([unanswered, pair]);
    });

    it('keeps non-empty text whole when every topic is shorter than the minimum', () => {
      expect(contents('Open 9-5\nمفتوح')).toEqual(['Open 9-5\nمفتوح']);
      expect(contents('Hi\n\nأهلًا')).toEqual(['Hi\n\nأهلًا']);
    });
  });

  describe('isTitleLine', () => {
    it.each(['Opening hours', 'Prices:', 'مواعيد العمل', 'How to book', 'Q&A'])(
      'treats "%s" as a heading',
      (line) => {
        expect(isTitleLine(line)).toBe(true);
      },
    );

    it.each([
      'We open at 9 AM.',
      'بتعملوا تبييض أسنان؟',
      '- Friday: closed',
      '1. Call us',
      '2026',
      'x',
      'A line that is far too long to be a heading because headings are short',
      'one two three four five six seven eight nine',
    ])('treats "%s" as text', (line) => {
      expect(isTitleLine(line)).toBe(false);
    });
  });
});
