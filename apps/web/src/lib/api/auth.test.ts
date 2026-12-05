import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { apiUrl, authHandlers, newSession, onboardedSession } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';

import { fetchMe, homePathFor, login, logout, signup } from './auth';
import { createApiClient } from './client';

const api = createApiClient();

describe('auth API', () => {
  it('signs up with the given body and returns the validated session', async () => {
    let body: unknown;
    server.use(
      http.post(apiUrl('/auth/signup'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(newSession, { status: 201 });
      }),
    );
    const input = { name: 'Mona', email: 'mona@clinic.example', password: 'longenough' };

    await expect(signup(api, input)).resolves.toEqual(newSession);
    expect(body).toEqual(input);
  });

  it('logs in, loads the current session and logs out', async () => {
    server.use(authHandlers.loginOk(), authHandlers.meOk(), authHandlers.logoutOk());

    await expect(login(api, { email: 'a@b.example', password: 'x' })).resolves.toEqual(
      onboardedSession,
    );
    await expect(fetchMe(api)).resolves.toEqual(newSession);
    await expect(logout(api)).resolves.toBeUndefined();
  });

  it('rejects a session body that breaks the shared contract', async () => {
    server.use(http.get(apiUrl('/auth/me'), () => HttpResponse.json({ user: null })));

    await expect(fetchMe(api)).rejects.toThrow();
  });

  it('sends unfinished onboarding to the wizard, everyone else to the dashboard', () => {
    expect(homePathFor(newSession)).toBe('/onboarding');
    expect(homePathFor(onboardedSession)).toBe('/dashboard');
  });
});
