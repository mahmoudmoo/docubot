/**
 * Where the E2E run points. Every value has a local default so `pnpm test:e2e` works on a
 * fresh clone after `pnpm db:up`; CI overrides them through `E2E_*` variables.
 */
export const WEB_URL = process.env.E2E_WEB_URL ?? 'http://localhost:3000';
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

/**
 * Dedicated database that `globalSetup` wipes and re-seeds before every run. It is never the
 * development database (`docubot`), so running the suite can't destroy local work.
 */
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgresql://docubot:docubot@localhost:5432/docubot_e2e';

/**
 * Password the seed gives the demo owner in the E2E database. A throwaway test value for a
 * database that is reset on every run; never used anywhere else.
 */
export const E2E_OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD ?? 'e2e-owner-password-local';

export const isCI = Boolean(process.env.CI);
