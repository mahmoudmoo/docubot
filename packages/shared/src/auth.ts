import { z } from 'zod';

/** Password length bounds. The upper bound caps hashing cost (argon2 work grows with input). */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 80;

/**
 * Body of `POST /auth/signup`. Error messages are i18n keys, translated by the web app.
 * Emails are trimmed and lower-cased first, so `Owner@Clinic.example ` and
 * `owner@clinic.example` are the same account (the database also enforces lower case).
 */
export const SignupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(NAME_MIN_LENGTH, { error: 'nameTooShort' })
    .max(NAME_MAX_LENGTH, { error: 'nameTooLong' }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'emailInvalid' }).max(254)),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, { error: 'passwordTooShort' })
    .max(PASSWORD_MAX_LENGTH, { error: 'passwordTooLong' }),
});

export type SignupInput = z.infer<typeof SignupSchema>;

/**
 * Body of `POST /auth/login`. Only presence is checked for the password: length rules belong to
 * signup, and telling a user "too short" at login would leak the policy for nothing.
 */
export const LoginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'emailInvalid' }).max(254)),
  password: z
    .string()
    .min(1, { error: 'passwordRequired' })
    .max(PASSWORD_MAX_LENGTH, { error: 'passwordTooLong' }),
});

export type LoginInput = z.infer<typeof LoginSchema>;

/**
 * Body of `PATCH /account/password`. The current password is only checked for presence (the
 * server verifies it); the new one follows the signup policy. Error messages are i18n keys.
 */
export const ChangePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, { error: 'currentPasswordRequired' })
    .max(PASSWORD_MAX_LENGTH, { error: 'passwordTooLong' }),
  newPassword: z
    .string()
    .min(PASSWORD_MIN_LENGTH, { error: 'passwordTooShort' })
    .max(PASSWORD_MAX_LENGTH, { error: 'passwordTooLong' }),
});

export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;

/** The change-password dialog: the API body plus a retype that never leaves the browser. */
export const ChangePasswordFormSchema = ChangePasswordSchema.extend({
  confirmPassword: z.string(),
}).refine((values) => values.confirmPassword === values.newPassword, {
  path: ['confirmPassword'],
  error: 'passwordsDoNotMatch',
});

export type ChangePasswordFormValues = z.input<typeof ChangePasswordFormSchema>;

/** The authenticated user as the API exposes it. Never contains the password hash. */
export const AuthUserSchema = z.object({
  id: z.string().min(1),
  email: z.string(),
  name: z.string(),
});

export const AuthWorkspaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullable(),
  onboardingStep: z.number().int().min(1).max(4),
  onboardingCompletedAt: z.iso.datetime().nullable(),
});

/** Body of `POST /auth/signup`, `/auth/login`, `/auth/refresh` and `GET /auth/me`. */
export const AuthSessionSchema = z.object({
  user: AuthUserSchema,
  workspace: AuthWorkspaceSchema,
});

export type AuthUser = z.infer<typeof AuthUserSchema>;
export type AuthWorkspace = z.infer<typeof AuthWorkspaceSchema>;
export type AuthSession = z.infer<typeof AuthSessionSchema>;

/** Cookie names shared by the API (sets them) and the web middleware (checks for them). */
export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';
/**
 * Non-secret hint that a refresh cookie exists. The refresh cookie is scoped to the auth routes,
 * so the web middleware cannot see it on page requests; without this hint a user whose 15-minute
 * access cookie expired would be bounced to the login page although their session is still
 * valid. It grants nothing: every API call still needs a valid access token.
 */
export const SESSION_HINT_COOKIE = 'has_session';
