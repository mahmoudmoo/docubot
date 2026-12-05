/**
 * Conventional Commits, enforced by the Husky commit-msg hook.
 * Scopes map to workspaces/areas; `repo` covers root tooling, `config` covers packages/config,
 * `auth` covers authentication across api and web, `db` covers the Prisma schema, migrations and
 * seed, `deploy` covers Vercel/Neon deployment.
 * @type {import('@commitlint/types').UserConfig}
 */
const config = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        'api',
        'auth',
        'db',
        'web',
        'widget',
        'e2e',
        'shared',
        'config',
        'ci',
        'deploy',
        'deps',
        'docs',
        'repo',
      ],
    ],
  },
};

export default config;
