import { randomInt } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const KEY_LENGTH = 16;

/** Matches a bot public key: `bot_` + 16 alphanumeric characters (also a DB CHECK constraint). */
export const PUBLIC_KEY_PATTERN = /^bot_[A-Za-z0-9]{16}$/;

/**
 * Generates a bot's public widget key, e.g. `bot_8f3K2qLm0ZxT7wYb`.
 *
 * The key is public (it sits in customers' HTML), but it must still be unguessable so nobody
 * can enumerate other tenants' bots: 16 characters from a 62-symbol alphabet ≈ 95 bits, drawn
 * with `crypto.randomInt` (CSPRNG, no modulo bias).
 */
export function generatePublicKey(): string {
  let key = 'bot_';
  for (let i = 0; i < KEY_LENGTH; i++) {
    key += ALPHABET.charAt(randomInt(ALPHABET.length));
  }
  return key;
}
