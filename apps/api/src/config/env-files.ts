import { join } from 'node:path';

/**
 * Which dotenv files `ConfigModule` loads, in priority order (first wins;
 * real process env always beats files).
 *
 * Outside production the documented `.env.example` is the last fallback so a
 * fresh clone runs with `pnpm i && pnpm dev`. Production never falls back:
 * a missing variable must crash the boot rather than silently use a local default.
 */
export function resolveEnvFiles(nodeEnv: string | undefined, apiDir: string): string[] {
  const repoRoot = join(apiDir, '..', '..');
  const files = [join(apiDir, '.env'), join(repoRoot, '.env')];
  if (nodeEnv !== 'production') {
    files.push(join(repoRoot, '.env.example'));
  }
  return files;
}
