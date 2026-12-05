import { ApiRequestError } from '@/lib/api/client';
import { ErrorCode } from '@docubot/shared';

export type ServerErrorKey = 'emailTaken' | 'invalidCredentials' | 'tooManyAttempts' | 'generic';

/** Maps an API failure to the translated message shown above the form. */
export function serverErrorKey(error: unknown): ServerErrorKey {
  if (!(error instanceof ApiRequestError)) {
    return 'generic';
  }
  if (error.status === 429) {
    return 'tooManyAttempts';
  }
  if (error.status === 409) {
    return 'emailTaken';
  }
  if (error.code === ErrorCode.INVALID_CREDENTIALS) {
    return 'invalidCredentials';
  }
  return 'generic';
}
