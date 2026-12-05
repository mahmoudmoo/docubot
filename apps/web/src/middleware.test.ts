import { describe, expect, it } from 'vitest';

import middleware, { config } from './middleware';

describe('middleware', () => {
  it('is the next-intl locale middleware', () => {
    expect(middleware).toBeTypeOf('function');
  });

  // eslint-disable-next-line security/detect-non-literal-regexp -- the pattern is our own constant
  const matcher = new RegExp(`^${config.matcher[0]}$`);

  it.each(['/', '/en', '/ar/dashboard', '/en/_ui'])('runs for page route %s', (path) => {
    expect(matcher.test(path)).toBe(true);
  });

  it.each(['/api/health', '/_next/static/chunk.js', '/favicon.ico', '/robots.txt'])(
    'skips %s',
    (path) => {
      expect(matcher.test(path)).toBe(false);
    },
  );
});
