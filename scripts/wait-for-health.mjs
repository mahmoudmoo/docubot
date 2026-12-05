#!/usr/bin/env node
/**
 * Post-deploy smoke test used by .github/workflows/deploy.yml.
 *
 * Polls `GET <url>` until it answers 200 with `version` equal to the expected commit SHA, so the
 * job only goes green once the new build — not the previous one still cached at the edge — is
 * serving traffic. Fails after the timeout (default 10 minutes).
 *
 * Usage: node scripts/wait-for-health.mjs <health-url> <expected-version> [timeout-seconds]
 */
const [url, expected, timeoutArg = '600'] = process.argv.slice(2);

if (!url || !expected) {
  process.stderr.write('usage: wait-for-health.mjs <health-url> <expected-version> [timeout-s]\n');
  process.exit(2);
}

const INTERVAL_MS = 10_000;
const deadline = Date.now() + Number(timeoutArg) * 1000;

/** One probe; returns a short human-readable status, or null when the expected build is live. */
async function probe() {
  try {
    const res = await fetch(url, {
      headers: { 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status !== 200) return `HTTP ${res.status}`;
    const body = await res.json();
    return body.version === expected ? null : `version ${String(body.version)}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

for (let attempt = 1; ; attempt += 1) {
  const status = await probe();
  if (status === null) {
    process.stdout.write(`${url} is healthy and serving ${expected}\n`);
    process.exit(0);
  }
  process.stdout.write(`attempt ${attempt}: ${status}; waiting for ${expected}\n`);
  if (Date.now() + INTERVAL_MS > deadline) {
    process.stderr.write(`timed out: ${url} never reported version ${expected}\n`);
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
}
