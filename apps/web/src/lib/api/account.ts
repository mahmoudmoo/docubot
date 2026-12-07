import type { ChangePasswordInput } from '@docubot/shared';

import type { ApiClient } from './client';

/**
 * `PATCH /account/password`. On success the API signs every other device out and replaces this
 * device's session cookies, so nothing else needs to happen client-side.
 */
export async function changePassword(api: ApiClient, input: ChangePasswordInput): Promise<void> {
  await api.request('/account/password', { method: 'PATCH', body: JSON.stringify(input) });
}
