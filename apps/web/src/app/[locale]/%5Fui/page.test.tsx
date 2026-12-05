import { afterEach, describe, expect, it, vi } from 'vitest';

import UiKitPage from './page';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('./ui-kit-demo', () => ({ UiKitDemo: () => null }));

describe('UiKitPage', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('renders in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(UiKitPage()).toBeTruthy();
  });

  it('is a 404 in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ENABLE_UI_KIT', '');
    expect(() => UiKitPage()).toThrow('NEXT_NOT_FOUND');
  });

  it('can be switched on explicitly in production (E2E only)', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ENABLE_UI_KIT', 'true');
    expect(UiKitPage()).toBeTruthy();
  });
});
