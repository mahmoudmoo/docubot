// ESLint preset for Node services (NestJS). Adds Node globals and the
// decorator-driven patterns NestJS relies on.
import globals from 'globals';
import tseslint from 'typescript-eslint';

import { base } from './base.mjs';

/**
 * @param {{ tsconfigRootDir: string }} options
 * @returns {import('typescript-eslint').ConfigArray}
 */
export function node(options) {
  return tseslint.config(...base(options), {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      // Nest modules/DTO holders are classes with only decorators.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  });
}
