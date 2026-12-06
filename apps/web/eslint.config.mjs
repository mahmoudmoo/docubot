import { react } from '@docubot/config/eslint/react';

// Physical-direction utilities break RTL. Use the logical ones: ms/me, ps/pe, start/end,
// text-start/end, rounded-s/e, border-s/e (Engineering Standards §11). A utility is matched at
// the start of a class token (after an optional variant prefix such as `md:` and `-`).
const PHYSICAL_UTILITY =
  /(^|[\s:!"'`])-?(?:[mp][lr]|left|right|text-(?:left|right)|rounded-(?:[lr]|tl|tr|bl|br)|border-[lr]|float-(?:left|right)|clear-(?:left|right))(?:-[\w[]|\s|$)/;

const TEXT = /[A-Za-z؀-ۿ]/;

/** Local rules that keep the UI bilingual: logical CSS only, no hard-coded visible text. */
const docubot = {
  rules: {
    'logical-css': {
      meta: { type: 'problem', schema: [] },
      create(context) {
        const check = (node, value) => {
          if (typeof value === 'string' && PHYSICAL_UTILITY.test(value)) {
            context.report({
              node,
              message:
                'Use logical utilities (ms/me, ps/pe, start/end, text-start/end) instead of left/right: they mirror in RTL.',
            });
          }
        };
        return {
          Literal: (node) => check(node, node.value),
          TemplateElement: (node) => check(node, node.value.raw),
        };
      },
    },
    'no-hardcoded-text': {
      meta: { type: 'problem', schema: [] },
      create(context) {
        return {
          JSXText(node) {
            if (TEXT.test(node.value)) {
              context.report({
                node,
                message:
                  'No hard-coded user-facing text: add a key to messages/{en,ar}.json and use next-intl.',
              });
            }
          },
        };
      },
    },
  },
};

export default [
  // Generated at build time by scripts/copy-widget.mjs from apps/widget (linted there).
  { ignores: ['public/widget.js'] },
  ...react({ tsconfigRootDir: import.meta.dirname, next: true }),
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}', 'src/test/**'],
    plugins: { docubot },
    rules: {
      'docubot/logical-css': 'error',
      'docubot/no-hardcoded-text': 'error',
    },
  },
];
