import { describe, expect, it } from 'vitest';

import { DEFAULT_SITE_URL, getSiteUrl } from './site-url';

describe('getSiteUrl', () => {
  it.each([undefined, '', '   ', 'not a url', 'javascript:alert(1)', 'ftp://example.com'])(
    'falls back to the default for %j',
    (raw) => {
      expect(getSiteUrl(raw)).toBe(DEFAULT_SITE_URL);
    },
  );

  it('keeps only the origin of a valid URL', () => {
    expect(getSiteUrl('https://docubot.example.com/some/path/')).toBe(
      'https://docubot.example.com',
    );
    expect(getSiteUrl(' http://localhost:3000 ')).toBe('http://localhost:3000');
  });
});
