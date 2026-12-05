import { describe, expect, it, vi } from 'vitest';

import ar from '../../messages/ar.json';
import en from '../../messages/en.json';
import loadConfig from './request';

// getRequestConfig is an identity helper at runtime: unwrap the callback we registered.
vi.mock('next-intl/server', () => ({
  getRequestConfig: (callback: unknown) => callback,
}));

type Loader = (args: { requestLocale: Promise<string | undefined> }) => Promise<{
  locale: string;
  messages: unknown;
}>;
const load = loadConfig as unknown as Loader;

describe('request config', () => {
  it('loads the messages of a supported locale', async () => {
    expect(await load({ requestLocale: Promise.resolve('en') })).toEqual({
      locale: 'en',
      messages: en,
    });
    expect(await load({ requestLocale: Promise.resolve('ar') })).toEqual({
      locale: 'ar',
      messages: ar,
    });
  });

  it.each([undefined, 'fr', '../../package'])(
    'falls back to Arabic for %s instead of importing an arbitrary file',
    async (requested) => {
      const result = await load({ requestLocale: Promise.resolve(requested) });
      expect(result).toEqual({ locale: 'ar', messages: ar });
    },
  );
});
