import { afterEach, describe, expect, it, vi } from 'vitest';

import { DemoSite } from '@/components/demo/demo-site';
import { DEMO_BOT_PUBLIC_KEY } from '@docubot/shared';

import DemoPage, { generateMetadata } from './page';

vi.mock('next-intl/server', async () => {
  const en = (await import('../../../../messages/en.json')).default;
  return {
    getTranslations: () =>
      Promise.resolve((key: 'meta.title' | 'meta.description') =>
        key === 'meta.title' ? en.demo.meta.title : en.demo.meta.description,
      ),
  };
});

/**
 * The page only picks the key; DemoSite's own tests cover the rendered script tag. (React 19
 * hoists and de-duplicates async scripts by `src` per document, so re-rendering the page in one
 * test file would keep the first key.)
 */
function renderedKey(): string {
  const element = DemoPage();
  expect(element.type).toBe(DemoSite);
  return (element.props as { botKey: string }).botKey;
}

describe('DemoPage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('passes the configured key to the widget', () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_BOT_KEY', 'bot_ConfiguredKey123');
    expect(renderedKey()).toBe('bot_ConfiguredKey123');
  });

  it.each([undefined, 'not-a-key'])(
    'falls back to the seeded demo key when the variable is %j',
    (value) => {
      vi.stubEnv('NEXT_PUBLIC_DEMO_BOT_KEY', value);
      expect(renderedKey()).toBe(DEMO_BOT_PUBLIC_KEY);
    },
  );

  it('has a localized title and no metadata for an unknown locale', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(metadata.title).toBe('Smile Care Dental Clinic — DocuBot live demo');
    expect(metadata.description).toContain('fictional dental clinic');
    expect(metadata.alternates?.canonical).toMatch(/\/en\/demo$/);
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'fr' }) })).resolves.toEqual(
      {},
    );
  });
});
