import { DOCUMENT_NAME_MAX_LENGTH } from '@docubot/shared';

import { sanitizeFileName, uniqueFileName } from './file-name';

describe('sanitizeFileName', () => {
  it.each([
    ['faq.txt', 'faq.txt'],
    ['../../etc/passwd.txt', 'passwd.txt'],
    ['C:\\fakepath\\prices-2026.pdf', 'prices-2026.pdf'],
    ['bad\u0000name\u0007.md', 'badname.md'],
    ['invoice\u202Etxt.exe.pdf', 'invoicetxt.exe.pdf'],
    ['  many   spaces .pdf ', 'many spaces .pdf'],
    ['.hidden.txt', 'hidden.txt'],
    ['الأسعار.pdf', 'الأسعار.pdf'],
    ['', 'document'],
    ['///', 'document'],
  ])('%j -> %j', (raw, expected) => {
    expect(sanitizeFileName(raw)).toBe(expected);
  });

  it('caps long names at the limit and keeps the extension', () => {
    const name = sanitizeFileName(`${'a'.repeat(300)}.docx`);
    expect(name).toHaveLength(DOCUMENT_NAME_MAX_LENGTH);
    expect(name.endsWith('.docx')).toBe(true);
  });

  it('caps long names without a usable extension', () => {
    expect(sanitizeFileName('b'.repeat(250))).toHaveLength(DOCUMENT_NAME_MAX_LENGTH);
  });
});

describe('uniqueFileName', () => {
  it('keeps a free name and reserves it', () => {
    const taken = new Set<string>();
    expect(uniqueFileName('faq.txt', taken)).toBe('faq.txt');
    expect(taken.has('faq.txt')).toBe(true);
  });

  it('suffixes duplicates before the extension, case-insensitively', () => {
    const taken = new Set(['faq.txt', 'faq (2).txt']);
    expect(uniqueFileName('FAQ.txt', taken)).toBe('FAQ (3).txt');
  });

  it('suffixes names without an extension', () => {
    expect(uniqueFileName('notes', new Set(['notes']))).toBe('notes (2)');
  });

  it('stays within the length limit when suffixing', () => {
    const long = `${'a'.repeat(DOCUMENT_NAME_MAX_LENGTH - 4)}.pdf`;
    const result = uniqueFileName(long, new Set([long.toLowerCase()]));
    expect(result).toHaveLength(DOCUMENT_NAME_MAX_LENGTH);
    expect(result.endsWith(' (2).pdf')).toBe(true);
  });

  it('treats a dot in a title as punctuation when the title has no extension', () => {
    const taken = new Set(['faq: do you take cards.']);
    expect(uniqueFileName('FAQ: Do you take cards.', taken, { hasExtension: false })).toBe(
      'FAQ: Do you take cards. (2)',
    );
  });
});
