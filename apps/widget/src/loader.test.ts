import { afterEach, describe, expect, it } from 'vitest';

import { findOwnScript, readLoaderOptions } from './loader';

const KEY = 'bot_AAAAAAAAAAAAAAAA';

function script(attributes: Record<string, string>): HTMLScriptElement {
  const element = document.createElement('script');
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  return element;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('readLoaderOptions', () => {
  it('reads data-bot and derives the API base from the script origin', () => {
    const options = readLoaderOptions(
      script({ src: 'https://docubot-web.vercel.app/widget.js?v=abc', 'data-bot': KEY }),
    );
    expect(options).toEqual({
      botKey: KEY,
      apiBase: 'https://docubot-web.vercel.app/api',
      assetOrigin: 'https://docubot-web.vercel.app',
    });
  });

  it('reads data-lang and a data-api override', () => {
    const options = readLoaderOptions(
      script({
        src: 'https://cdn.example/widget.js',
        'data-bot': KEY,
        'data-lang': 'ar',
        'data-api': 'https://docubot-api.vercel.app/',
      }),
    );
    expect(options).toMatchObject({ language: 'ar', apiBase: 'https://docubot-api.vercel.app' });
  });

  it('ignores an unknown data-lang', () => {
    const options = readLoaderOptions(
      script({ src: 'https://cdn.example/widget.js', 'data-bot': KEY, 'data-lang': 'fr' }),
    );
    expect(options).not.toHaveProperty('language');
  });

  it.each([
    ['no script', null],
    ['a missing data-bot', script({ src: 'https://cdn.example/widget.js' })],
    ['a malformed key', script({ src: 'https://cdn.example/widget.js', 'data-bot': '<x>' })],
    ['an inline script', script({ 'data-bot': KEY })],
    [
      'a non-http data-api',
      script({ src: 'https://cdn.example/widget.js', 'data-bot': KEY, 'data-api': 'javascript:1' }),
    ],
  ])('returns undefined for %s', (_label, element) => {
    expect(readLoaderOptions(element)).toBeUndefined();
  });
});

describe('findOwnScript', () => {
  it('falls back to the tag with data-bot when currentScript is not set', () => {
    const element = script({ src: 'https://cdn.example/widget.js', 'data-bot': KEY });
    document.body.append(element);
    expect(findOwnScript(document)).toBe(element);
  });

  it('prefers document.currentScript', () => {
    const element = script({ src: 'https://cdn.example/widget.js' });
    const doc = { currentScript: element, querySelector: () => null } as unknown as Document;
    expect(findOwnScript(doc)).toBe(element);
  });
});
