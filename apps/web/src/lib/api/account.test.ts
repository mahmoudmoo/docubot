import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { apiError, apiUrl } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';

import { changePassword } from './account';
import { ApiRequestError, createApiClient } from './client';

const api = createApiClient();
const input = { currentPassword: 'old-password-1', newPassword: 'new-password-2' };

describe('account API', () => {
  it('sends the passwords with PATCH /account/password', async () => {
    let seen: { method: string; body: unknown } | undefined;
    server.use(
      http.patch(apiUrl('/account/password'), async ({ request }) => {
        seen = { method: request.method, body: await request.json() };
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(changePassword(api, input)).resolves.toBeUndefined();

    expect(seen).toEqual({ method: 'PATCH', body: input });
  });

  it('surfaces the stable error code', async () => {
    server.use(
      http.patch(apiUrl('/account/password'), () => apiError(400, 'INVALID_CURRENT_PASSWORD')),
    );

    await expect(changePassword(api, input)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_CURRENT_PASSWORD',
    });
    await expect(changePassword(api, input)).rejects.toBeInstanceOf(ApiRequestError);
  });
});
