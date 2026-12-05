// ESLint preset for browser code (Next.js web, widget): adds a11y and hooks rules.
import nextPlugin from '@next/eslint-plugin-next';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import { base } from './base.mjs';

/**
 * @param {{ tsconfigRootDir: string, next?: boolean }} options
 * @returns {import('typescript-eslint').ConfigArray}
 */
export function react({ tsconfigRootDir, next = false }) {
  return tseslint.config(
    ...base({ tsconfigRootDir }),
    {
      languageOptions: { globals: { ...globals.browser } },
    },
    jsxA11y.flatConfigs.strict,
    reactHooks.configs.flat['recommended-latest'],
    ...(next
      ? [
          {
            plugins: { '@next/next': nextPlugin },
            rules: {
              ...nextPlugin.configs.recommended.rules,
              ...nextPlugin.configs['core-web-vitals'].rules,
            },
          },
        ]
      : []),
  );
}
