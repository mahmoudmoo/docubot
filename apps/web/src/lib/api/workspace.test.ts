import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { apiUrl } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { freshWorkspace } from '@/test/msw/workspace-handlers';

import { createApiClient } from './client';
import { deleteWorkspace, fetchWorkspace, updateOnboarding, updateWorkspace } from './workspace';

const api = createApiClient();

describe('workspace API', () => {
  it('fetches the validated workspace', async () => {
    server.use(http.get(apiUrl('/workspace'), () => HttpResponse.json(freshWorkspace)));
    await expect(fetchWorkspace(api)).resolves.toEqual(freshWorkspace);
  });

  it('sends details with PATCH /workspace', async () => {
    let seen: { method: string; body: unknown } | undefined;
    server.use(
      http.patch(apiUrl('/workspace'), async ({ request }) => {
        seen = { method: request.method, body: await request.json() };
        return HttpResponse.json({ ...freshWorkspace, name: 'Smile Care' });
      }),
    );

    const result = await updateWorkspace(api, { name: 'Smile Care', website: null });

    expect(result.name).toBe('Smile Care');
    expect(seen).toEqual({ method: 'PATCH', body: { name: 'Smile Care', website: null } });
  });

  it('sends progress with PATCH /workspace/onboarding', async () => {
    let body: unknown;
    server.use(
      http.patch(apiUrl('/workspace/onboarding'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...freshWorkspace, onboardingStep: 2 });
      }),
    );

    await expect(updateOnboarding(api, { step: 2 })).resolves.toMatchObject({ onboardingStep: 2 });
    expect(body).toEqual({ step: 2 });
  });

  it('rejects a response that breaks the contract', async () => {
    server.use(http.get(apiUrl('/workspace'), () => HttpResponse.json({ id: 'w1' })));
    await expect(fetchWorkspace(api)).rejects.toThrow();
  });

  it('deletes with DELETE /workspace and the typed confirmation', async () => {
    let seen: { method: string; body: unknown } | undefined;
    server.use(
      http.delete(apiUrl('/workspace'), async ({ request }) => {
        seen = { method: request.method, body: await request.json() };
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(deleteWorkspace(api, 'Smile Care')).resolves.toBeUndefined();

    expect(seen).toEqual({ method: 'DELETE', body: { confirmName: 'Smile Care' } });
  });
});
