import { randomBytes } from 'node:crypto';

/**
 * Environment for the auth integration suite. Must be imported before AppModule (ConfigModule
 * validates process.env on import). The database is the migrated Testcontainers instance.
 */
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? '';
// Random per run: tests never need a fixed signing secret, and none is committed.
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.AUTH_RATE_LIMIT = '5';
process.env.AUTH_COOKIE_PATH_PREFIX = '/api';

export {};
