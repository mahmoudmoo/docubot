/**
 * `pnpm i18n:check`: fails when a translation key exists in one language but not the other.
 * Runs in the CI lint job through the root `pnpm lint`. Executed by Node's built-in
 * TypeScript support, so it stays dependency-free.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { compareMessages, type Messages } from '../src/i18n/compare-messages.ts';

function load(locale: string): Messages {
  const file = fileURLToPath(new URL(`../messages/${locale}.json`, import.meta.url));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- `locale` is one of two constants below
  return JSON.parse(readFileSync(file, 'utf8')) as Messages;
}

const { missing, extra } = compareMessages(load('en'), load('ar'));

for (const key of missing) process.stderr.write(`Missing in ar.json: ${key}\n`);
for (const key of extra) process.stderr.write(`Missing in en.json: ${key}\n`);

if (missing.length + extra.length > 0) {
  process.stderr.write('i18n:check failed: en.json and ar.json must have identical keys.\n');
  process.exit(1);
}
process.stdout.write('i18n:check passed: en.json and ar.json are in sync.\n');
