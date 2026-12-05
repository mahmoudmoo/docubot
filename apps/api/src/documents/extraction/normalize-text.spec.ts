import { normalizePdfGlyphs, normalizeText } from './normalize-text';

describe('normalizeText', () => {
  it('strips NUL bytes and control characters but keeps tabs inside lines as spaces', () => {
    expect(normalizeText('Price\u0000 list\u0007\tEGP')).toBe('Price list EGP');
  });

  it('unifies line endings, trims lines and keeps one blank line between paragraphs', () => {
    expect(normalizeText('\uFEFF  Title  \r\n\r\n\r\n\r\n  body   text \rnext\n')).toBe(
      'Title\n\nbody text\nnext',
    );
  });

  it('keeps Arabic text intact', () => {
    const arabic = 'العيادة مفتوحة من السبت إلى الخميس.';
    expect(normalizeText(`  ${arabic}  `)).toBe(arabic);
  });

  it('returns an empty string for whitespace-only input', () => {
    expect(normalizeText(' \n\t\u0000 \n')).toBe('');
  });
});

describe('normalizePdfGlyphs', () => {
  it('folds Arabic presentation forms back to regular letters', () => {
    // "عيادة" written with contextual presentation-form glyphs.
    expect(normalizePdfGlyphs('\uFECB\uFBFE\uFE8E\uFEA9\uFE93')).toBe('عيادة');
  });

  it('maps Persian yeh and heh doachashmee to the Arabic letters', () => {
    expect(normalizePdfGlyphs('\u06CC\u06BE')).toBe('\u064A\u0647');
  });

  it('leaves Latin text alone', () => {
    expect(normalizePdfGlyphs('Teeth cleaning costs 500 EGP.')).toBe(
      'Teeth cleaning costs 500 EGP.',
    );
  });
});
