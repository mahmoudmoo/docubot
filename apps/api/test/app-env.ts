import { randomBytes } from 'node:crypto';

/**
 * Environment for test/app.int-spec.ts. `ConfigModule.forRoot()` validates `process.env` as soon as
 * AppModule is imported, so these must be set by a module imported before it (not in beforeAll).
 */
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS =
  'http://localhost:3000, https://docubot-web-*-mahmoud-ashraf2.vercel.app';
process.env.APP_VERSION = 'int-test-sha';
process.env.DATABASE_URL = 'postgresql://docubot:docubot@localhost:5432/docubot';
// Random per run: tests never need a fixed signing secret, and none is committed.
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');

export {};
