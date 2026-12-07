import { z } from 'zod';

import { AuthWorkspaceSchema } from './auth';

export const WORKSPACE_NAME_MIN_LENGTH = 2;
export const WORKSPACE_NAME_MAX_LENGTH = 100;
export const ONBOARDING_STEP_COUNT = 4;

export const DefaultLanguageSchema = z.enum(['AUTO', 'AR', 'EN']);
export const FallbackModeSchema = z.enum(['ASK_EMAIL', 'SAY_ONLY']);

export type DefaultLanguage = z.infer<typeof DefaultLanguageSchema>;
export type FallbackMode = z.infer<typeof FallbackModeSchema>;

/** One DNS label: letters/digits/hyphens, no leading or trailing hyphen, at most 63 chars. */
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
/** At least two labels and an alphabetic TLD (`localhost` and bare IPs are not business sites). */
const HOSTNAME = new RegExp(`^(?:${LABEL}\\.)+[a-z]{2,63}$`);
const HOSTNAME_MAX_LENGTH = 253;

/**
 * Reduces what a person types ("https://www.Clinic.example/en?x=1") to a bare hostname
 * ("www.clinic.example"), or `null` when the result is not a valid domain.
 *
 * Credentials, ports, paths, queries and fragments are dropped, so what is stored can be
 * compared with an `Origin` host later (widget allowed domains) and can never smuggle markup.
 */
export function normalizeWebsite(input: string): string | null {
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
  return host.length <= HOSTNAME_MAX_LENGTH && HOSTNAME.test(host) ? host : null;
}

/**
 * Website input: blank clears it (`null`), anything else must normalise to a valid domain.
 * Error messages are i18n keys, translated by the web app.
 */
export const WebsiteSchema = z.string().transform((value, ctx): string | null => {
  if (value.trim() === '') {
    return null;
  }
  const host = normalizeWebsite(value);
  if (host === null) {
    ctx.issues.push({ code: 'custom', message: 'websiteInvalid', input: value });
    return z.NEVER;
  }
  return host;
});

const WorkspaceNameSchema = z
  .string()
  .trim()
  .min(WORKSPACE_NAME_MIN_LENGTH, { error: 'workspaceNameTooShort' })
  .max(WORKSPACE_NAME_MAX_LENGTH, { error: 'workspaceNameTooLong' });

/**
 * Body of `PATCH /workspace`. Only these fields are editable: Zod drops everything else
 * (`ownerId`, `onboardingStep`, `onboardingCompletedAt`...) so a client cannot mass-assign them.
 */
export const UpdateWorkspaceSchema = z.object({
  name: WorkspaceNameSchema.optional(),
  website: WebsiteSchema.optional(),
  defaultLanguage: DefaultLanguageSchema.optional(),
  fallbackMode: FallbackModeSchema.optional(),
});

export type UpdateWorkspaceInput = z.infer<typeof UpdateWorkspaceSchema>;

/** Step 1 of the wizard: the name is required here, unlike a partial settings update. */
export const BusinessDetailsSchema = UpdateWorkspaceSchema.required({
  name: true,
  website: true,
  defaultLanguage: true,
});

export type BusinessDetailsInput = z.infer<typeof BusinessDetailsSchema>;
export type BusinessDetailsFormValues = z.input<typeof BusinessDetailsSchema>;

/**
 * Body of `PATCH /workspace/onboarding`: exactly one of `{ step: 1..4 }` (move to a step) or
 * `{ completed: true }` (finish the wizard). An object with a refinement, not a union, so it can
 * back a Nest DTO class.
 */
export const OnboardingProgressSchema = z
  .object({
    step: z.number().int().min(1).max(ONBOARDING_STEP_COUNT).optional(),
    completed: z.literal(true).optional(),
  })
  .refine((body) => (body.step === undefined) !== (body.completed === undefined), {
    error: 'progressInvalid',
  });

export type OnboardingProgressInput = z.infer<typeof OnboardingProgressSchema>;

/** The workspace as the API exposes it. Never contains `ownerId`. */
export const WorkspaceSchema = AuthWorkspaceSchema.extend({
  website: z.string().nullable(),
  defaultLanguage: DefaultLanguageSchema,
  fallbackMode: FallbackModeSchema,
});

export type Workspace = z.infer<typeof WorkspaceSchema>;

/**
 * Body of `DELETE /workspace`: the workspace name typed by the owner. Compared exactly (no
 * trimming or case folding) by the service, so a stray keystroke can never delete a workspace.
 */
export const DeleteWorkspaceSchema = z.object({
  confirmName: z.string().min(1, { error: 'confirmNameRequired' }).max(254),
});

export type DeleteWorkspaceInput = z.infer<typeof DeleteWorkspaceSchema>;
