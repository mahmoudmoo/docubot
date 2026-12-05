#!/usr/bin/env node
/**
 * Guard for Engineering Standards §7: no test may reach a real AI API.
 *
 * Scans every tracked test file, the E2E package and the CI workflows for real AI SDK
 * imports, real AI hostnames, or an AI_PROVIDER switched to anything but `fake`. Runs as
 * part of `pnpm lint`, so CI fails before such a test could ever spend money or leak data.
 * The runtime half of the guard is the env setup in apps/api/test/force-fake-ai.ts and
 * apps/e2e/playwright.config.ts, which pin AI_PROVIDER=fake.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TEST_FILE =
  /(\.(spec|test|int-spec)\.[cm]?[jt]sx?$)|(^apps\/e2e\/.*\.[cm]?[jt]s$)|(^apps\/api\/test\/)/;
const WORKFLOW_FILE = /^\.github\/workflows\/.*\.ya?ml$/;

const RULES = [
  {
    name: 'real AI SDK import',
    pattern: /from\s+['"](@google\/genai|@google\/generative-ai|openai|@anthropic-ai\/sdk)['"]/,
  },
  {
    name: 'real AI API host',
    pattern:
      /(generativelanguage|aiplatform)\.googleapis\.com|api\.openai\.com|api\.anthropic\.com/,
  },
  {
    name: 'AI_PROVIDER set to a real provider',
    pattern: /AI_PROVIDER\s*(=|:)\s*['"]?(?!fake\b)[a-z]+/,
  },
];

// The env-schema spec names 'gemini' only to prove production rejects
// the fake provider; they never set the process environment.
const ALLOWED = new Set(['apps/api/src/config/env.schema.spec.ts']);

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  encoding: 'utf8',
})
  .split('\n')
  .filter((file) => (TEST_FILE.test(file) || WORKFLOW_FILE.test(file)) && !ALLOWED.has(file));

const problems = [];
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (rule.pattern.test(line))
        problems.push(`${file}:${index + 1}: ${rule.name}: ${line.trim()}`);
    }
  });
}

if (problems.length > 0) {
  process.stderr.write(
    `Tests must use the fake AI provider (Standards §7):\n${problems.join('\n')}\n`,
  );
  process.exit(1);
}
process.stdout.write(`check-no-real-ai: ${files.length} test/CI files clean\n`);
