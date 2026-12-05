import { describe, expect, it } from 'vitest';

import RootLayout from './layout';

describe('RootLayout', () => {
  it('only passes children through: <html> is owned by the [locale] layout', () => {
    const child = <p>child</p>;
    expect(RootLayout({ children: child })).toBe(child);
  });
});
