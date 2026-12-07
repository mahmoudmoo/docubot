import { z } from 'zod';

import { DEMO_BOT_PUBLIC_KEY } from '@docubot/shared';

export const PRODUCTION_WEB_HOST = 'docubot-web.vercel.app';

/** GitHub Actions passes an unset secret or variable as "": treat it as not set. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

/** Environment of `pnpm seed:demo` (prisma/seed-live-demo.ts). */
export const LiveDemoEnvSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    // Must match the key the web app's demo page was built with (NEXT_PUBLIC_DEMO_BOT_KEY,
    // default DEMO_BOT_PUBLIC_KEY), so both default to the same constant.
    DEMO_BOT_PUBLIC_KEY: optional(z.string().trim()).transform(
      (value) => value ?? DEMO_BOT_PUBLIC_KEY,
    ),
    DEMO_ALLOWED_DOMAINS: optional(z.string()).transform((value) =>
      (value ?? PRODUCTION_WEB_HOST)
        .split(',')
        .map((domain) => domain.trim())
        .filter(Boolean),
    ),
    DEMO_DRAIN_URL: optional(z.url({ protocol: /^https?$/ })),
    CRON_SECRET: optional(z.string().min(16)),
    DEMO_DRAIN_TIMEOUT_SECONDS: optional(z.coerce.number().int().positive()).transform(
      (value) => value ?? 600,
    ),
  })
  .refine((env) => env.DEMO_DRAIN_URL === undefined || env.CRON_SECRET !== undefined, {
    error: 'DEMO_DRAIN_URL needs CRON_SECRET (the drain route is protected by it)',
    path: ['CRON_SECRET'],
  });
