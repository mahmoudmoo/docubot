import { generatePublicKey, PUBLIC_KEY_PATTERN } from './public-key';

describe('generatePublicKey', () => {
  it('returns bot_ followed by 16 alphanumeric characters', () => {
    for (let i = 0; i < 100; i++) {
      expect(generatePublicKey()).toMatch(PUBLIC_KEY_PATTERN);
    }
  });

  it('does not repeat keys', () => {
    const keys = new Set(Array.from({ length: 1000 }, () => generatePublicKey()));

    expect(keys.size).toBe(1000);
  });

  it('rejects keys of the wrong shape', () => {
    expect(PUBLIC_KEY_PATTERN.test('bot_short')).toBe(false);
    expect(PUBLIC_KEY_PATTERN.test('key_8f3K2qLm0ZxT7wYb')).toBe(false);
    expect(PUBLIC_KEY_PATTERN.test('bot_8f3K2qLm0ZxT7wY!')).toBe(false);
  });
});
