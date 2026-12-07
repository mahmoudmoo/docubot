import { describe, expect, it } from 'vitest';

import { passwordStrength } from './password-strength';

describe('passwordStrength', () => {
  it.each([
    ['', 'empty'],
    ['abc', 'weak'],
    ['abcdefg', 'weak'],
    ['abcdefgh', 'weak'],
    ['abcdefgh12', 'fair'],
    ['Abcdefgh12!', 'strong'],
    ['correct horse battery staple', 'strong'],
    ['Tr0ub4dor&3-horse', 'strong'],
  ] as const)('%j is %s', (password, expected) => {
    expect(passwordStrength(password)).toBe(expected);
  });
});
