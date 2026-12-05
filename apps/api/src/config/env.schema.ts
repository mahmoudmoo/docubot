import { z } from 'zod';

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
    // Build identifier reported by GET /health. The deploy workflow sets it to the deployed
    // commit SHA; Vercel's own Git deployments (PR previews) expose VERCEL_GIT_COMMIT_SHA.
    APP_VERSION: BuildId.optional(),
    VERCEL_GIT_COMMIT_SHA: BuildId.optional(),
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
  })
  .transform(({ AI_PROVIDER, APP_VERSION, VERCEL_GIT_COMMIT_SHA, ...env }) => ({
    ...env,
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
