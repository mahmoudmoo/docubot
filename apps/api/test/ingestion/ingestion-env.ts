import { randomBytes } from 'node:crypto';

import '../auth/auth-env';

/**
 * Environment for the ingestion suite: the auth env plus a cron secret. Must be imported before
 * AppModule (ConfigModule validates process.env on import). Random per run: nothing is committed.
 */
process.env.CRON_SECRET = randomBytes(24).toString('hex');

export {};
