/**
 * Publishes the embeddable widget from the web app (DOC-17): copies the built
 * `apps/widget/dist/widget.js` to `public/widget.js`, its fonts to `public/widget-fonts/`, and
 * writes `public/widget-version.json` with a content hash. The install snippet uses that hash as
 * `widget.js?v=<hash>`, which next.config.ts serves with a one-year immutable cache; a new build
 * means a new hash, so browsers fetch the new file.
 *
 * Runs before `next build` (Turborepo builds @docubot/widget first, it is a dependency) and
 * before `next dev` with `--if-present`, where a missing bundle is only a warning.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const bundle = join(webRoot, '..', 'widget', 'dist', 'widget.js');
const publicDir = join(webRoot, 'public');
const require = createRequire(import.meta.url);

/** [package-relative font file, published name] — the names boot.ts registers. */
const FONTS = [
  ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter-latin.woff2'],
  [
    '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2',
    'ibm-plex-sans-arabic-400.woff2',
  ],
  [
    '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-600-normal.woff2',
    'ibm-plex-sans-arabic-600.woff2',
  ],
];

if (!existsSync(bundle)) {
  const message = `copy-widget: ${bundle} not found — build @docubot/widget first`;
  if (process.argv.includes('--if-present')) {
    process.stderr.write(`${message} (skipped)\n`);
    process.exit(0);
  }
  throw new Error(message);
}

mkdirSync(join(publicDir, 'widget-fonts'), { recursive: true });
const source = readFileSync(bundle);
writeFileSync(join(publicDir, 'widget.js'), source);
const version = createHash('sha256').update(source).digest('hex').slice(0, 12);
writeFileSync(join(publicDir, 'widget-version.json'), `${JSON.stringify({ version })}\n`);
for (const [from, to] of FONTS) {
  copyFileSync(require.resolve(from), join(publicDir, 'widget-fonts', to));
}
process.stdout.write(`copy-widget: public/widget.js (v=${version}) and fonts\n`);
