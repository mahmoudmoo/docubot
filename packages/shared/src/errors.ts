import { z } from 'zod';

/**
 * Stable, machine-readable error codes returned by the API. Clients branch on
 * `code`, never on `message` (which is human-readable and may change).
 */
export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  /** Login failed. Same code for unknown email and wrong password (no account enumeration). */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  BAD_REQUEST: 'BAD_REQUEST',
  /** Upload whose extension, declared MIME type or actual bytes are not an accepted document. */
  UNSUPPORTED_FILE_TYPE: 'UNSUPPORTED_FILE_TYPE',
  /** Upload above the per-file size limit (`MAX_DOCUMENT_BYTES`). */
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  /** More files in one upload request than `MAX_FILES_PER_UPLOAD`, or none at all. */
  TOO_MANY_FILES: 'TOO_MANY_FILES',
  /** The workspace already holds `MAX_DOCUMENTS_PER_WORKSPACE` documents. */
  DOCUMENT_LIMIT_REACHED: 'DOCUMENT_LIMIT_REACHED',
  /** Bot colour whose contrast against white text is below 4.5:1 (unreadable header). */
  LOW_CONTRAST: 'LOW_CONTRAST',
  /** Change password: the current password is wrong. A 400, never a 401 (that means "session expired"). */
  INVALID_CURRENT_PASSWORD: 'INVALID_CURRENT_PASSWORD',
  /** Change password: the new password equals the current one. */
  PASSWORD_UNCHANGED: 'PASSWORD_UNCHANGED',
  /** Delete workspace: the typed confirmation does not match the workspace name. */
  CONFIRMATION_MISMATCH: 'CONFIRMATION_MISMATCH',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * Every non-2xx API response has this shape. `requestId` lets support match a
 * user-reported error to server logs without exposing internals.
 */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string(),
    requestId: z.string().min(1),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;
