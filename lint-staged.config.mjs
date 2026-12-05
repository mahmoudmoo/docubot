/**
 * Runs on staged files before every commit. ESLint runs from each workspace
 * root so it picks up that workspace's flat config.
 * @type {import('lint-staged').Configuration}
 */
const workspaces = ['apps/api', 'apps/web', 'apps/widget', 'apps/e2e', 'packages/shared'];

const config = {
  '*': 'prettier --write --ignore-unknown',
};

for (const ws of workspaces) {
  config[`${ws}/**/*.{ts,tsx}`] = (files) =>
    `pnpm --dir ${ws} exec eslint --max-warnings=0 --fix ${files.map((f) => `"${f}"`).join(' ')}`;
}

export default config;
