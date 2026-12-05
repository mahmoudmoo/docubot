import unit from './jest.config.mjs';

/**
 * Integration tests (`*.int-spec.ts`): boot the real Nest application and hit it over HTTP.
 * @type {import('jest').Config}
 */
const config = {
  ...unit,
  testMatch: ['<rootDir>/test/**/*.int-spec.ts', '<rootDir>/src/**/*.int-spec.ts'],
  collectCoverage: false,
  coverageThreshold: undefined,
};

export default config;
