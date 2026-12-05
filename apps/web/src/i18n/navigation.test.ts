import { describe, expect, it } from 'vitest';

import { getPathname } from './navigation';

describe('navigation', () => {
  it('prefixes pathnames with the locale', () => {
    expect(getPathname({ href: '/dashboard', locale: 'en' })).toBe('/en/dashboard');
    expect(getPathname({ href: '/dashboard', locale: 'ar' })).toBe('/ar/dashboard');
  });
});
