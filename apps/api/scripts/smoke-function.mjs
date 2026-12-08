/**
 * Smoke test of the Vercel function bundle (`dist/function/main.cjs`, see bundle-function.mjs):
 * boots it with Node's require(esm) switched off and waits for `GET /health` to answer 200.
 *
 * The Vercel launcher breaks require(esm) (DOC-30), so a bundle that still require()s an ESM-only
 * package works under plain Node and crashes only once deployed. `--no-experimental-require-module`
 * makes plain Node fail the same way, so CI catches that before a deploy does.
 *
 * Needs no database: /health is liveness only. Run after `pnpm build`.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const bundle = join(apiDir, 'dist/function/main.cjs');
const port = process.env.SMOKE_PORT ?? '4099';
const TIMEOUT_MS = 30_000;

if (!existsSync(bundle)) {
  throw new Error(`${bundle} is missing: run \`pnpm build\` first`);
}

const child = spawn(process.execPath, ['--no-experimental-require-module', bundle], {
  cwd: apiDir,
  // Placeholder values that pass env validation; nothing here reaches a real service.
  env: {
    PATH: process.env.PATH,
    NODE_ENV: 'test',
    API_PORT: port,
    CORS_ORIGINS: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://smoke:smoke@127.0.0.1:1/smoke',
    AI_PROVIDER: 'fake',
    JWT_ACCESS_SECRET: 'smoke-test-only-not-a-secret-0123456789abcdef',
    LOG_LEVEL: 'warn',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
});

let exited = false;
child.on('exit', (code) => {
  exited = true;
  if (code !== null && code !== 0) {
    process.stderr.write(`function bundle exited with code ${code} before answering /health\n`);
    process.exit(1);
  }
});

const deadline = Date.now() + TIMEOUT_MS;
let body;
while (!exited && Date.now() < deadline) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    if (res.ok) {
      body = await res.json();
      break;
    }
  } catch {
    // Not listening yet.
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
}
child.kill();

if (body?.status !== 'ok') {
  process.stderr.write(
    `function bundle did not answer GET /health within ${TIMEOUT_MS / 1000} s\n`,
  );
  process.exit(1);
}
process.stdout.write(`function bundle OK without require(esm): ${JSON.stringify(body)}\n`);
