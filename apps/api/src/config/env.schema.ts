import { z } from 'zod';

import { WIDGET_BOT_PER_DAY_DEFAULT } from '@docubot/shared';

import { isValidCorsOrigin } from '../common/http/cors-origins';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export const AI_PROVIDERS = ['fake', 'gemini'] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];

/** A commit SHA or release tag; the character set keeps arbitrary text out of /health. */
const BuildId = z
  .string()
  .trim()
  .regex(/^[\w.+-]{1,64}$/, 'must be 1-64 letters, digits or . _ + -');

/**
 * The placeholder committed in `.env.example` for local development. Production refuses it, so
 * a deploy that forgot to set a real secret crashes instead of signing tokens with a public value.
 */
export const EXAMPLE_JWT_SECRET = 'local-dev-only-not-a-secret-change-me-in-prod';

/** `''` or absolute path segments without a trailing slash, e.g. `/api`. */
function isPathPrefix(value: string): boolean {
  if (value === '') {
    return true;
  }
  const [head, ...segments] = value.split('/');
  return head === '' && segments.every((segment) => /^[a-z0-9-]+$/.test(segment));
}

/** HS256 keys shorter than the hash output (32 bytes) weaken the MAC (RFC 7518 §3.2). */
const JwtSecret = z.string().min(32, { error: 'must be at least 32 characters' });

/**
 * Every environment variable the API reads. Validated once at boot so a
 * misconfigured deploy crashes immediately instead of failing on first use.
 */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    CORS_ORIGINS: z
      .string()
      .min(1)
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      )
      .pipe(
        z
          .array(
            z.string().refine(isValidCorsOrigin, {
              error:
                'must be an http(s) origin; one "*" is allowed inside the first host label only',
            }),
          )
          .min(1),
      ),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    // Optional here so the default can depend on NODE_ENV (see the refinement below).
    AI_PROVIDER: z.enum(AI_PROVIDERS).optional(),
    // Gemini API key (runtime secret). Required when AI_PROVIDER=gemini; never logged or echoed.
    GEMINI_API_KEY: z.string().trim().min(1).optional(),
    // Gemini embedding model; asked for 768-dim output to match Chunk.embedding vector(768).
    GEMINI_EMBEDDING_MODEL: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9.-]{0,63}$/, 'must be a model id like gemini-embedding-001')
      .default('gemini-embedding-001'),
    // Gemini model that writes chat answers. Flash-Lite: lowest time-to-first-token, and its
    // default "minimal" thinking leaves the 400-token output cap to the answer itself.
    GEMINI_CHAT_MODEL: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9.-]{0,63}$/, 'must be a model id like gemini-3.5-flash-lite')
      .default('gemini-3.5-flash-lite'),
    // Shared secret Vercel Cron sends as "Authorization: Bearer <CRON_SECRET>" to the ingestion
    // drain route. Unset: the route rejects every call (on-demand drains still run).
    CRON_SECRET: z.string().min(16, { error: 'must be at least 16 characters' }).optional(),
    // Build identifier reported by GET /health. The deploy workflow sets it to the deployed
    // commit SHA; Vercel's own Git deployments (PR previews) expose VERCEL_GIT_COMMIT_SHA.
    APP_VERSION: BuildId.optional(),
    VERCEL_GIT_COMMIT_SHA: BuildId.optional(),
    // Signs access tokens (JWT HS256). Rotation: move the old value to JWT_ACCESS_SECRET_PREVIOUS
    // for 15 min (one access-token lifetime) so sessions survive the switch (docs/deploy.md).
    JWT_ACCESS_SECRET: JwtSecret,
    JWT_ACCESS_SECRET_PREVIOUS: JwtSecret.optional(),
    // Requests per minute per IP on signup/login/refresh. 5 in production (Standards §10);
    // raised only by the E2E harness, whose browsers all share one IP.
    AUTH_RATE_LIMIT: z.coerce.number().int().min(1).max(10_000).default(5),
    // Widget messages per bot per day (all visitors together): caps the AI spend of one public
    // key, whose per-visitor limits a scripted client could dodge by faking visitor ids.
    WIDGET_BOT_DAILY_LIMIT: z.coerce
      .number()
      .int()
      .min(1)
      .max(1_000_000)
      .default(WIDGET_BOT_PER_DAY_DEFAULT),
    // Path prefix under which browsers reach the API. The web app proxies /api/* to it, so the
    // refresh cookie must be scoped to /api/auth to be sent back (see auth-cookies.ts).
    AUTH_COOKIE_PATH_PREFIX: z
      .string()
      .refine(isPathPrefix, { error: 'must be empty or like /api' })
      .default('/api'),
    // Set to "1" by the Vercel runtime. Vercel's edge overwrites X-Forwarded-For with the real
    // client IP, so only there is it safe to trust that header for per-IP rate limits.
    VERCEL: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    // Security: the fake provider answers anything with canned text and never checks
    // grounding, so it must not serve real visitors. Production has no default either:
    // a forgotten variable must crash the boot instead of silently going fake.
    if (env.NODE_ENV === 'production' && env.AI_PROVIDER !== 'gemini') {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_PROVIDER'],
        message: 'must be "gemini" when NODE_ENV=production (the fake provider is test-only)',
      });
    }
    if (env.AI_PROVIDER === 'gemini' && env.GEMINI_API_KEY === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['GEMINI_API_KEY'],
        message: 'is required when AI_PROVIDER=gemini',
      });
    }
    if (env.NODE_ENV === 'production' && env.JWT_ACCESS_SECRET === EXAMPLE_JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'is the public .env.example placeholder; generate a real secret (docs/deploy.md)',
      });
    }
    // Security: a raised limit is only for the E2E harness; production keeps 5/min/IP (§10).
    if (env.NODE_ENV === 'production' && env.AUTH_RATE_LIMIT > 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_RATE_LIMIT'],
        message: 'must be at most 5 when NODE_ENV=production',
      });
    }
  })
  .transform(({ AI_PROVIDER, APP_VERSION, VERCEL_GIT_COMMIT_SHA, VERCEL, ...env }) => ({
    ...env,
    TRUST_PROXY: VERCEL === '1',
    AI_PROVIDER: AI_PROVIDER ?? ('fake' satisfies AiProviderName),
    // Undefined locally: /health then falls back to the package version.
    APP_VERSION: APP_VERSION ?? VERCEL_GIT_COMMIT_SHA,
  }));

export type Env = z.infer<typeof EnvSchema>;

/**
 * `ConfigModule` validate hook.
 *
 * @throws Error listing every invalid/missing variable by name. Values are never
 * echoed back because they may be secrets that would end up in deploy logs.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  return result.data;
}
