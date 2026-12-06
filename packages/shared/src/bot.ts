import { z } from 'zod';

export const BOT_NAME_MIN = 2;
export const BOT_NAME_MAX = 40;
export const WELCOME_MESSAGE_MAX = 500;
export const MAX_SUGGESTED_QUESTIONS = 4;
export const SUGGESTED_QUESTION_MIN = 3;
export const SUGGESTED_QUESTION_MAX = 80;
export const MAX_ALLOWED_DOMAINS = 10;
export const SIMILARITY_THRESHOLD_MIN = 0.5;
export const SIMILARITY_THRESHOLD_MAX = 0.9;
/** Minimum WCAG contrast of white text on the bot colour (AA for normal text). */
export const MIN_COLOR_CONTRAST = 4.5;

/** The five curated bot colours; each passes the contrast rule against white text. */
export const BOT_COLOR_PALETTE = ['#4F46E5', '#0F766E', '#C2410C', '#0369A1', '#BE185D'] as const;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function linearChannel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance of a `#RRGGBB` colour (WCAG 2.x). */
function luminance(hex: string): number {
  const channel = (start: number) =>
    linearChannel(Number.parseInt(hex.slice(start, start + 2), 16));
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio of white text on `hex` (1–21). */
export function contrastWithWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

/** Whether white text on `hex` is readable: a palette colour or any colour with ratio ≥ 4.5. */
export function hasSufficientContrast(hex: string): boolean {
  return contrastWithWhite(hex) >= MIN_COLOR_CONTRAST;
}

/** One DNS label. */
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const ALLOWED_HOST = new RegExp(`^(?:\\*\\.)?(?:${LABEL}\\.)+[a-z]{2,63}$`);

/**
 * Normalises what an owner types into an allow-list entry: a bare lowercase hostname, optionally
 * with a leading `*.` wildcard (`*.example.com`), or `localhost`. Scheme, credentials, port, path,
 * query and fragment are dropped. Returns `null` when the result is not a valid entry.
 *
 * Whether `localhost` is acceptable depends on the environment, so the API enforces that rule.
 */
export function normalizeAllowedDomain(input: string): string | null {
  const withoutScheme = input
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  const end = withoutScheme.search(/[/?#]/);
  const authority = end === -1 ? withoutScheme : withoutScheme.slice(0, end);
  const host = authority
    .slice(authority.lastIndexOf('@') + 1)
    .replace(/:\d*$/, '')
    .replace(/\.$/, '');
  if (host === 'localhost') return host;
  return host.length <= 253 && ALLOWED_HOST.test(host) ? host : null;
}

const AllowedDomainSchema = z.string().transform((value, ctx): string => {
  const host = normalizeAllowedDomain(value);
  if (host === null) {
    ctx.issues.push({ code: 'custom', message: 'domainInvalid', input: value });
    return z.NEVER;
  }
  return host;
});

/** Error messages are i18n keys (`bot.validation.*`), translated by the web app. */
export const BotNameSchema = z
  .string()
  .trim()
  .min(BOT_NAME_MIN, { error: 'botNameTooShort' })
  .max(BOT_NAME_MAX, { error: 'botNameTooLong' });

export const WelcomeMessageSchema = z
  .string()
  .trim()
  .min(1, { error: 'welcomeRequired' })
  .max(WELCOME_MESSAGE_MAX, { error: 'welcomeTooLong' });

export const BotColorSchema = z
  .string()
  .regex(HEX_COLOR, { error: 'colorInvalid' })
  .transform((value) => value.toUpperCase());

export const SuggestedQuestionSchema = z
  .string()
  .trim()
  .min(SUGGESTED_QUESTION_MIN, { error: 'questionTooShort' })
  .max(SUGGESTED_QUESTION_MAX, { error: 'questionTooLong' });

export const SimilarityThresholdSchema = z
  .number()
  .min(SIMILARITY_THRESHOLD_MIN, { error: 'thresholdRange' })
  .max(SIMILARITY_THRESHOLD_MAX, { error: 'thresholdRange' });

/**
 * Body of `PATCH /bot`. Only these fields are editable (`publicKey` changes only through
 * `POST /bot/rotate-key`). The contrast rule and the production `localhost` rule are enforced by
 * the API service, which returns the dedicated `LOW_CONTRAST` code.
 */
export const UpdateBotSchema = z.object({
  name: BotNameSchema.optional(),
  welcomeMessage: WelcomeMessageSchema.optional(),
  color: BotColorSchema.optional(),
  suggestedQuestions: z
    .array(SuggestedQuestionSchema)
    .max(MAX_SUGGESTED_QUESTIONS, { error: 'tooManyQuestions' })
    .optional(),
  allowedDomains: z
    .array(AllowedDomainSchema)
    .max(MAX_ALLOWED_DOMAINS, { error: 'tooManyDomains' })
    .transform((domains) => [...new Set(domains)])
    .optional(),
  similarityThreshold: SimilarityThresholdSchema.optional(),
});

export type UpdateBotInput = z.infer<typeof UpdateBotSchema>;

/** The bot as the API exposes it. */
export const BotSchema = z.object({
  publicKey: z.string(),
  name: z.string(),
  welcomeMessage: z.string(),
  color: z.string(),
  suggestedQuestions: z.array(z.string()),
  allowedDomains: z.array(z.string()),
  similarityThreshold: z.number(),
});

export type Bot = z.infer<typeof BotSchema>;

export const RotateKeyResponseSchema = z.object({ publicKey: z.string() });
export type RotateKeyResponse = z.infer<typeof RotateKeyResponseSchema>;
