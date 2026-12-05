import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import RootLayout, { metadata } from './layout';

// next/font only works inside the Next compiler; stub it with the variables it would expose.
vi.mock('./fonts', () => ({
  inter: { variable: 'font-inter-var' },
  plexArabic: { variable: 'font-plex-arabic-var' },
}));

describe('RootLayout', () => {
  it('sets language, direction and both font variables on <html>', () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <p>child</p>
      </RootLayout>,
    );

    expect(html).toContain(
      '<html lang="en" dir="ltr" class="font-inter-var font-plex-arabic-var">',
    );
    expect(html).toContain('<body><p>child</p></body>');
  });

  it('titles the document DocuBot', () => {
    expect(metadata.title).toBe('DocuBot');
  });
});
