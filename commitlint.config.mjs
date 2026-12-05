/**
 * Conventional Commits, enforced by the Husky commit-msg hook.
 * Scopes map to workspaces/areas; `repo` covers root tooling, `config` covers packages/config,
 * `db` covers the Prisma schema, migrations and seed.
 * @type {import('@commitlint/types').UserConfig}
 */
const config = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      ['api', 'db', 'web', 'widget', 'e2e', 'shared', 'config', 'ci', 'deps', 'docs', 'repo'],
    ],
  },
};

export default config;
