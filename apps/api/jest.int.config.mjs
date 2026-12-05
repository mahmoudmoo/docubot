import unit from './jest.config.mjs';

/**
 * Integration tests (`*.int-spec.ts`): real Nest app over HTTP and a real Postgres + pgvector
 * (Testcontainers, started and migrated once per run in test/global-setup.ts).
 * @type {import('jest').Config}
 */
const config = {
  ...unit,
  testMatch: ['<rootDir>/test/**/*.int-spec.ts', '<rootDir>/src/**/*.int-spec.ts'],
  collectCoverage: false,
  coverageThreshold: undefined,
  globalSetup: '<rootDir>/test/global-setup.ts',
  globalTeardown: '<rootDir>/test/global-teardown.ts',
  // Test files share one database and truncate it between tests, so they must not overlap.
  maxWorkers: 1,
  testTimeout: 30_000,
};

export default config;
