import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WidgetConfig } from '@docubot/shared';

import { boot } from './boot';
import { HOST_ID } from './widget';

const KEY = 'bot_AAAAAAAAAAAAAAAA';

const config: WidgetConfig = {
  name: 'Smile Assistant',
  businessName: 'Smile Care',
  welcomeMessage: 'Hi!',
  color: '#4F46E5',
  suggestedQuestions: [],
  language: 'auto',
};

function embed(extra: Record<string, string> = {}): HTMLScriptElement {
  const script = document.createElement('script');
  script.setAttribute('src', 'https://docubot-web.vercel.app/widget.js');
  script.dataset.bot = KEY;
  for (const [name, value] of Object.entries(extra)) script.setAttribute(name, value);
  return script;
}

beforeEach(() => {
  delete window.DocuBot;
  document.documentElement.lang = '';
  document.documentElement.dir = '';
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('boot', () => {
  it('defines only window.DocuBot with open() and close()', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(config)));
    const before = new Set(Object.keys(window));

    const widget = await boot(embed());

    const added = Object.keys(window).filter((key) => !before.has(key));
    expect(added).toEqual(['DocuBot']);
    expect(Object.keys(window.DocuBot ?? {})).toEqual(['open', 'close']);
    expect(Object.isFrozen(window.DocuBot)).toBe(true);

    window.DocuBot?.open();
    expect(widget?.isOpen).toBe(true);
    window.DocuBot?.close();
    expect(widget?.isOpen).toBe(false);
  });

  it('fetches the config from the script origin and renders the widget', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(config));
    vi.stubGlobal('fetch', fetchMock);

    const widget = await boot(embed());

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `https://docubot-web.vercel.app/api/public/bots/${KEY}/config`,
    );
    expect(document.getElementById(HOST_ID)).toBe(widget?.host);
  });

  it('does not render when the config request fails (e.g. 403 for a non-allowed origin)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403 })));
    await expect(boot(embed())).resolves.toBeUndefined();
    expect(document.getElementById(HOST_ID)).toBeNull();
    expect(() => window.DocuBot?.open()).not.toThrow();
  });

  it('does not render without a valid script tag', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(boot(null)).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('mounts once when the snippet is pasted twice', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(config)));
    await boot(embed());
    await expect(boot(embed())).resolves.toBeUndefined();
    expect(document.querySelectorAll(`#${HOST_ID}`)).toHaveLength(1);
  });

  it('follows an Arabic RTL page when the bot language is auto', async () => {
    document.documentElement.lang = 'ar';
    document.documentElement.dir = 'rtl';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(config)));
    const widget = await boot(embed());
    expect(widget?.shadow.querySelector('.panel')?.getAttribute('lang')).toBe('ar');
    expect(widget?.shadow.querySelector('.root')?.getAttribute('dir')).toBe('rtl');
  });

  it('prefers data-lang, then the bot language, over the page language', async () => {
    document.documentElement.lang = 'ar';
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ ...config, language: 'en' }))),
    );
    let widget = await boot(embed());
    expect(widget?.shadow.querySelector('.panel')?.getAttribute('lang')).toBe('en');

    widget?.destroy();
    delete window.DocuBot;
    widget = await boot(embed({ 'data-lang': 'ar' }));
    expect(widget?.shadow.querySelector('.panel')?.getAttribute('lang')).toBe('ar');
  });

  it('registers DocuBot fonts from the script origin when FontFace exists', async () => {
    const added: { family: string; source: string }[] = [];
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(
          readonly family: string,
          readonly source: string,
        ) {}
      },
    );
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { add: (face: { family: string; source: string }) => added.push(face) },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(config)));

    await boot(embed());

    expect(added.map((face) => face.family)).toContain('DocuBot Inter');
    expect(added[0]?.source).toContain('https://docubot-web.vercel.app/widget-fonts/');
  });

  it('waits for the DOM when loaded in <head>', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(config)));
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const booting = boot(embed());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.getElementById(HOST_ID)).toBeNull();

    readyState.mockReturnValue('complete');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await booting;
    expect(document.getElementById(HOST_ID)).not.toBeNull();
  });
});
