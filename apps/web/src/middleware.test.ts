import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import middleware, { config } from './middleware';

function run(path: string, cookies: Record<string, string> = {}) {
  const request = new NextRequest(new URL(path, 'http://localhost:3000'));
  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }
  return middleware(request);
}

const location = (response: Response) => response.headers.get('location');

describe('middleware', () => {
  // eslint-disable-next-line security/detect-non-literal-regexp -- the pattern is our own constant
  const matcher = new RegExp(`^${config.matcher[0]}$`);

  it.each(['/', '/en', '/ar/dashboard', '/en/_ui'])('runs for page route %s', (path) => {
    expect(matcher.test(path)).toBe(true);
  });

  it.each([
    '/api/health',
    '/api/auth/login',
    '/_next/static/chunk.js',
    '/favicon.ico',
    '/robots.txt',
  ])('skips %s', (path) => {
    expect(matcher.test(path)).toBe(false);
  });

  describe('auth gate', () => {
    it.each([
      '/en/dashboard',
      '/ar/dashboard/kb',
      '/en/onboarding',
      '/ar/onboarding/2',
      '/en/knowledge-base',
      '/ar/playground',
      '/en/conversations',
      '/ar/widget',
      '/en/settings',
    ])('redirects %s to the login page of its locale without session cookies', (path) => {
      const response = run(path);
      const locale = path.split('/')[1];

      expect(response.status).toBe(307);
      expect(location(response)).toBe(`http://localhost:3000/${locale}/login`);
    });

    it.each([{ access_token: 'jwt' }, { has_session: '1' }])(
      'lets a visitor with %o into the dashboard',
      (cookies) => {
        const response = run('/en/dashboard', cookies);

        expect(location(response)).toBeNull();
      },
    );

    it.each(['/en/login', '/ar/signup'])(
      'sends a logged-in visitor from %s to the dashboard',
      (path) => {
        const response = run(path, { has_session: '1' });

        expect(location(response)).toBe(`http://localhost:3000/${path.split('/')[1]}/dashboard`);
      },
    );

    it.each(['/en/login', '/ar/signup', '/en', '/ar/dashboards'])(
      'leaves %s alone for guests',
      (path) => {
        expect(location(run(path))).toBeNull();
      },
    );

    it('hands unprefixed paths to the locale middleware first', () => {
      const response = run('/dashboard');

      expect(location(response)).toMatch(/\/(ar|en)\/dashboard$/);
    });
  });
});
