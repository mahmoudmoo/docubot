/**
 * The public live demo (DOC-24): a fictional dental clinic page served by the web app at
 * `/[locale]/demo`, chatting with a real bot that `pnpm seed:demo` creates.
 */

/** Same shape the API generates and a DB CHECK constraint enforces: `bot_` + 16 alphanumerics. */
export const BOT_PUBLIC_KEY_PATTERN = /^bot_[A-Za-z0-9]{16}$/;

/**
 * Public key of the demo bot. Fixed (not generated) so the demo page and the seeded bot match
 * deterministically, with no key to copy between the database and the web app's build.
 *
 * Not a secret: every bot key is printed in its site's HTML. A random key only protects a bot
 * from being *found*; this one is published on purpose. What protects it is the same as for any
 * bot — the allowed-domains check (it answers only on the demo host) and the rate limits below.
 * `NEXT_PUBLIC_DEMO_BOT_KEY` (web) and `DEMO_BOT_PUBLIC_KEY` (seed) can override it together.
 */
export const DEMO_BOT_PUBLIC_KEY = 'bot_SmileCareDemo001';

/** Demo bot: messages per visitor (visitorId + IP) per minute. Stricter than a customer bot. */
export const DEMO_VISITOR_PER_MINUTE = 10;
/** Demo bot: messages per day across all visitors, to cap what an anonymous demo can cost. */
export const DEMO_BOT_PER_DAY = 500;

/** The value of `NEXT_PUBLIC_DEMO_BOT_KEY` if it is a well-formed key, else the default key. */
export function resolveDemoBotKey(configured: string | undefined): string {
  const key = configured?.trim() ?? '';
  return BOT_PUBLIC_KEY_PATTERN.test(key) ? key : DEMO_BOT_PUBLIC_KEY;
}
