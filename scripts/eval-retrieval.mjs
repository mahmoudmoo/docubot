#!/usr/bin/env node
/**
 * Manual retrieval calibration against the REAL Gemini embedding API (DOC-27).
 *
 *   GEMINI_API_KEY=... node scripts/eval-retrieval.mjs [--threshold 0.6]
 *
 * Never part of a test suite or CI (Standards §7: tests use the fake provider). It costs a few
 * embedding calls (two batch requests per corpus), reads the key only from the environment and
 * sends it only in the `x-goog-api-key` header — never in a URL or in the output.
 *
 * It chunks two corpora with the production chunker — the owner's short bilingual clinic file
 * and the five demo-clinic fixtures — embeds chunks as RETRIEVAL_DOCUMENT and questions as
 * RETRIEVAL_QUERY (768 dims, L2-normalised, like GeminiEmbeddingProvider), and prints each
 * question's best cosine score, the in-scope vs out-of-scope distributions, and the threshold
 * that separates them. The "whole file" baseline is what the pre-DOC-27 chunker produced for
 * files this short (one chunk), so the effect of topic-focused chunks is visible side by side.
 *
 * Requires Node ≥ 22.18 (it imports the TypeScript chunker with Node's built-in type stripping).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { chunkText } from '../apps/api/src/ingestion/chunker.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(ROOT, 'apps', 'api', 'prisma', 'fixtures');
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DIMENSIONS = 768;

/** The shape of the owner's production test file (`smile-care-test.txt`, ≈ 900 characters). */
const OWNER_FILE = [
  'Smile Care Dental Clinic',
  'Opening hours\nSaturday to Thursday from 10 AM to 10 PM. Friday from 2 PM to 10 PM.',
  'Location\n15 Abbas El Akkad Street, Nasr City, Cairo, second floor.',
  'Prices\nCheck-up: 300 EGP. Scaling and polishing: 500 EGP. Teeth whitening: 2,000 EGP.',
  'Booking\nBook by phone or WhatsApp on 0100 000 0000, or through the chat on our website.',
  'مواعيد العمل\nمن السبت للخميس من 10 الصبح لـ 10 بالليل، والجمعة من 2 الضهر لـ 10 بالليل.',
  'العنوان\n15 شارع عباس العقاد، مدينة نصر، القاهرة، الدور التاني.',
  'الأسعار\nالكشف بـ 300 جنيه، والتنظيف بـ 500 جنيه، وتبييض الأسنان بـ 2000 جنيه.',
  'الحجز\nاحجز بالتليفون أو واتساب على 0100 000 0000 أو من الشات على موقعنا.',
].join('\n\n');

/** Demo fixtures with the document type the seed gives them (MD is chunked as Markdown). */
const DEMO = [
  ['prices-2026.txt', false],
  ['insurance-partners.txt', false],
  ['clinic-hours-and-locations.txt', true],
  ['booking-policy.txt', false],
  ['faq.txt', false],
];

const IN_SCOPE = [
  'How much is teeth whitening?',
  'What are your opening hours?',
  'Are you open on Friday?',
  'Where is the clinic?',
  'How do I book an appointment?',
  'How much is a check-up?',
  'الكشف بكام',
  'الكشف بكام ؟',
  'مواعيدكم إيه؟',
  'العيادة فين؟',
  'إزاي أحجز؟',
  'تبييض الأسنان بكام؟',
];

const OUT_OF_SCOPE = [
  'بتعملوا زراعة شعر؟',
  'Do you do hair transplants?',
  'Can I get laser eye surgery?',
  'Do you sell car insurance?',
  'What is the weather in Cairo today?',
  'مين كسب الماتش امبارح؟',
];

const { values: args } = parseArgs({
  options: { threshold: { type: 'string', default: '0.6' } },
  // `pnpm eval:retrieval -- --threshold 0.6` forwards the `--` too.
  allowPositionals: true,
});
const threshold = Number(args.threshold);
const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-001';
if (!apiKey) {
  process.stderr.write('Set GEMINI_API_KEY in the environment (it is never printed).\n');
  process.exit(1);
}
if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
  process.stderr.write('--threshold must be a number between 0 and 1.\n');
  process.exit(1);
}

function normalize(values) {
  const norm = Math.hypot(...values);
  return norm === 0 ? values : values.map((value) => value / norm);
}

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

async function embed(texts, taskType) {
  const vectors = [];
  for (let start = 0; start < texts.length; start += 100) {
    const batch = texts.slice(start, start + 100);
    const response = await fetch(`${API_BASE}/models/${model}:batchEmbedContents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        requests: batch.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text }] },
          taskType,
          outputDimensionality: DIMENSIONS,
        })),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      throw new Error(`Gemini answered HTTP ${response.status}`);
    }
    const body = await response.json();
    vectors.push(...body.embeddings.map(({ values }) => normalize(values)));
  }
  return vectors;
}

const fmt = (score) => score.toFixed(3);
const oneLine = (text) => text.replace(/\s+/g, ' ').slice(0, 60);

function stats(scores) {
  const sorted = [...scores].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return `min ${fmt(sorted[0])} · median ${fmt(median)} · max ${fmt(sorted.at(-1))}`;
}

async function evaluate(name, chunks, questionVectors) {
  const chunkVectors = await embed(chunks, 'RETRIEVAL_DOCUMENT');
  const best = (vector) => {
    let top = { score: -1, chunk: '' };
    chunkVectors.forEach((chunkVector, i) => {
      const score = dot(vector, chunkVector);
      if (score > top.score) top = { score, chunk: chunks[i] };
    });
    return top;
  };
  const questions = [...IN_SCOPE, ...OUT_OF_SCOPE];
  const results = questions.map((question, i) => ({
    question,
    inScope: i < IN_SCOPE.length,
    ...best(questionVectors[i]),
  }));

  process.stdout.write(`\n## ${name} — ${chunks.length} chunk(s)\n`);
  for (const result of results) {
    const verdict = result.score >= threshold ? 'answers ' : 'fallback';
    const kind = result.inScope ? 'in ' : 'out';
    process.stdout.write(
      `  [${kind}] ${fmt(result.score)} ${verdict}  ${result.question.padEnd(38)} → ${oneLine(result.chunk)}\n`,
    );
  }
  const inScores = results.filter((r) => r.inScope).map((r) => r.score);
  const outScores = results.filter((r) => !r.inScope).map((r) => r.score);
  const answered = inScores.filter((score) => score >= threshold).length;
  const blocked = outScores.filter((score) => score < threshold).length;
  process.stdout.write(`  in-scope:     ${stats(inScores)}\n`);
  process.stdout.write(`  out-of-scope: ${stats(outScores)}\n`);
  process.stdout.write(
    `  at threshold ${threshold}: ${answered}/${inScores.length} in-scope answered, ` +
      `${blocked}/${outScores.length} out-of-scope fell back\n`,
  );
  const lowestIn = Math.min(...inScores);
  const highestOut = Math.max(...outScores);
  process.stdout.write(
    lowestIn > highestOut
      ? `  separable: any threshold in (${fmt(highestOut)}, ${fmt(lowestIn)}]; midpoint ${fmt((lowestIn + highestOut) / 2)}\n`
      : `  overlap: lowest in-scope ${fmt(lowestIn)} ≤ highest out-of-scope ${fmt(highestOut)} — ` +
          'the no-answer check of the model is the second gate there\n',
  );
}

const questionVectors = await embed([...IN_SCOPE, ...OUT_OF_SCOPE], 'RETRIEVAL_QUERY');
process.stdout.write(`Model ${model}, ${DIMENSIONS} dims, threshold ${threshold}\n`);

await evaluate(
  'Owner file, whole file as one chunk (before DOC-27)',
  [OWNER_FILE],
  questionVectors,
);
await evaluate(
  'Owner file, topic-focused chunks (DOC-27)',
  chunkText(OWNER_FILE).map((chunk) => chunk.content),
  questionVectors,
);
await evaluate(
  'Demo-clinic fixtures, topic-focused chunks (DOC-27)',
  DEMO.flatMap(([file, markdown]) =>
    chunkText(readFileSync(join(FIXTURES, file), 'utf8'), { markdown }).map(
      (chunk) => chunk.content,
    ),
  ),
  questionVectors,
);
