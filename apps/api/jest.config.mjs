/**
 * Unit tests (`*.spec.ts`). Coverage gates per Engineering Standards §7.
 * Bootstrap wiring (main.ts, *.module.ts, app.setup.ts) is exercised by the
 * integration suite instead, so it is excluded from the unit coverage gate.
 * @type {import('jest').Config}
 */
const config = {
  rootDir: '.',
  testEnvironment: 'node',
  modulePathIgnorePatterns: ['<rootDir>/dist/'],
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  transform: {
    '^.+\\.ts$': [
      '@swc/jest',
      {
        jsc: {
          parser: { syntax: 'typescript', decorators: true },
          transform: { legacyDecorator: true, decoratorMetadata: true },
          target: 'es2022',
        },
      },
    ],
  },
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/**/*.int-spec.ts',
    '!src/main.ts',
    '!src/app.setup.ts',
    '!src/**/*.module.ts',
  ],
  coverageThreshold: {
    global: { lines: 85, branches: 80, functions: 85, statements: 85 },
  },
  coverageReporters: ['text-summary', 'text', 'lcov', 'json-summary'],
};

export default config;
