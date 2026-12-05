import { expect, test } from '../fixtures';

test.describe('API health', { tag: '@smoke' }, () => {
  test('GET /health reports the API as up', async ({ api }) => {
    const response = await api.health();

    expect(response.status()).toBe(200);
    expect(response.headers()['x-request-id']).toBeTruthy();
    expect(await response.json()).toMatchObject({ status: 'ok' });
  });
});
