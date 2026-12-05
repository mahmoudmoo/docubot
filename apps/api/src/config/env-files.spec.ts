import { join } from 'node:path';

import { resolveEnvFiles } from './env-files';

describe('resolveEnvFiles', () => {
  const apiDir = join('/repo', 'apps', 'api');
  const root = join('/repo');

  it('falls back to .env.example outside production', () => {
    expect(resolveEnvFiles('development', apiDir)).toEqual([
      join(apiDir, '.env'),
      join(root, '.env'),
      join(root, '.env.example'),
    ]);
  });

  it('treats an unset NODE_ENV as non-production', () => {
    expect(resolveEnvFiles(undefined, apiDir)).toContain(join(root, '.env.example'));
  });

  it('never loads .env.example in production', () => {
    expect(resolveEnvFiles('production', apiDir)).not.toContain(join(root, '.env.example'));
  });
});
