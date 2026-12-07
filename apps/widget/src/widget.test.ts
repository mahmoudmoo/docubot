import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChatEvent, WidgetConfig } from '@docubot/shared';

import { ApiError, type ChatRequest } from './api';
import { WidgetStorage } from './storage';
import { type ChatApi, ChatWidget, HOST_ID, type WidgetOptions } from './widget';

const FSI = String.fromCharCode(0x2068);
const LRI = String.fromCharCode(0x2066);
const PDI = String.fromCharCode(0x2069);

const KEY = 'bot_AAAAAAAAAAAAAAAA';

const config: WidgetConfig = {
  name: 'Smile Assistant',
  businessName: 'Smile Care',
  welcomeMessage: 'أهلاً بيك في Smile Care!\nHi! Ask me about prices.',
  color: '#0F766E',
  suggestedQuestions: ['الكشف بكام؟', 'What are your opening hours?'],
  language: 'auto',
};

function answer(text: string[], language: 'en' | 'ar', sources = ['prices-2026.pdf']): ChatEvent[] {
  return [
    { event: 'meta', data: { conversationId: 'conv1', language } },
    ...text.map((chunk): ChatEvent => ({ event: 'token', data: { text: chunk } })),
    {
      event: 'sources',
      data: sources.map((documentName) => ({ documentId: 'd1', documentName, score: 0.9 })),
    },
    { event: 'done', data: { messageId: 'msg1', fallback: false, askEmail: false } },
  ];
}

/** A fake API: each chat call plays the next scripted reply (events, or an error to throw). */
function fakeApi(replies: (ChatEvent[] | Error)[]) {
  const calls: ChatRequest[] = [];
  const api: ChatApi & { calls: ChatRequest[]; feedback: ReturnType<typeof vi.fn> } = {
    calls,
    chat(body: ChatRequest) {
      calls.push(body);
      const reply = replies.shift() ?? [];
      return (async function* () {
        await Promise.resolve();
        if (reply instanceof Error) throw reply;
        for (const event of reply) {
          yield event;
          await Promise.resolve();
        }
      })();
    },
    feedback: vi.fn().mockResolvedValue(undefined),
    lead: vi.fn().mockResolvedValue(undefined),
  };
  return api;
}

let widget: ChatWidget | undefined;

function mount(overrides: Partial<WidgetOptions> = {}) {
  const api = fakeApi([]);
  widget = new ChatWidget({
    config,
    language: 'en',
    pageRtl: false,
    api,
    storage: new WidgetStorage(KEY),
    ...overrides,
  });
  const $ = (selector: string): HTMLElement => {
    const found = widget?.shadow.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`missing ${selector}`);
    return found;
  };
  const $$ = (selector: string) => [
    ...(widget?.shadow.querySelectorAll<HTMLElement>(selector) ?? []),
  ];
  return { widget, api, $, $$ };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  widget?.destroy();
  widget = undefined;
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('ChatWidget', () => {
  it('mounts one #docubot-root host with an open shadow root', () => {
    const { widget } = mount();
    expect(document.getElementById(HOST_ID)).toBe(widget.host);
    expect(widget.host.shadowRoot).toBe(widget.shadow);
    // No style or element of ours leaks into the page outside the host.
    expect(document.head.children).toHaveLength(0);
    expect(document.body.children).toHaveLength(1);
  });

  // jsdom does not implement the shadow-DOM cascade (it applies page rules inside shadow trees
  // and ignores shadow styles), so the computed-colour check of a host `* { color: red }` runs in
  // a real browser in apps/e2e/tests/widget.spec.ts. Here: the structure that guarantees it.
  it('keeps its styles inside the shadow root and sets its own colour and font', () => {
    const { widget } = mount();
    const sheets = widget.shadow.adoptedStyleSheets;
    expect(sheets).toHaveLength(1);
    const css = [...(sheets[0]?.cssRules ?? [])].map((rule) => rule.cssText).join('\n');
    expect(css).toMatch(/:host\s*\{\s*all: initial;?\s*\}/);
    expect(css).toMatch(/\.root\s*\{[^}]*color: var\(--db-text\)/);
    expect((document.adoptedStyleSheets as CSSStyleSheet[] | undefined) ?? []).toHaveLength(0);
    expect(document.querySelectorAll('style')).toHaveLength(0);
  });

  it('falls back to a <style> element inside the shadow root without constructable sheets', () => {
    const original = globalThis.CSSStyleSheet;
    vi.stubGlobal('CSSStyleSheet', undefined);
    try {
      const { widget } = mount();
      expect(widget.shadow.querySelector('style')?.textContent).toContain('.bubble');
      expect(document.querySelectorAll('style')).toHaveLength(0);
    } finally {
      vi.stubGlobal('CSSStyleSheet', original);
    }
  });

  it('renders the header, welcome message, chips and footer from the config', () => {
    const { $, $$ } = mount();
    expect($('.title').textContent).toBe('Smile Assistant');
    expect($('.subtitle').textContent).toBe(`Answers from ${FSI}Smile Care${PDI}'s documents`);
    const welcome = [...$('.welcome').children] as HTMLElement[];
    expect(welcome.map((line) => [line.textContent, line.dir])).toEqual([
      ['أهلاً بيك في Smile Care!', 'rtl'],
      ['Hi! Ask me about prices.', 'ltr'],
    ]);
    expect($$('.chip').map((chip) => chip.textContent)).toEqual(config.suggestedQuestions);
    expect($$('.chip')[0]?.dir).toBe('rtl');
    expect($('.footer').textContent).toBe('Powered by DocuBot');
    expect($('.root').style.getPropertyValue('--db-accent')).toBe('#0F766E');
  });

  it('renders Arabic UI strings with dir=rtl on the panel', () => {
    const { $ } = mount({ language: 'ar' });
    expect($('.panel').dir).toBe('rtl');
    expect($('.panel').lang).toBe('ar');
    expect($('.subtitle').textContent).toBe(`إجابات من مستندات ${FSI}Smile Care${PDI}`);
    expect(($('.input') as HTMLInputElement).placeholder).toBe('اكتب سؤالك...');
  });

  it('puts the bubble at the bottom end corner: left on RTL pages', () => {
    expect(mount({ pageRtl: true }).$('.root').dir).toBe('rtl');
    widget?.destroy();
    expect(mount({ pageRtl: false }).$('.root').dir).toBe('ltr');
  });

  it('opens with focus in the input and closes with focus back on the bubble', () => {
    const { widget, $ } = mount();
    const bubble = $('.bubble');
    expect(bubble.getAttribute('aria-controls')).toBe($('.panel').id);
    expect($('.panel').getAttribute('role')).toBe('dialog');

    bubble.click();
    expect(widget.isOpen).toBe(true);
    expect(bubble.getAttribute('aria-expanded')).toBe('true');
    expect(widget.shadow.activeElement).toBe($('.input'));

    $('.close').click();
    expect(widget.isOpen).toBe(false);
    expect(bubble.getAttribute('aria-expanded')).toBe('false');
    expect(widget.shadow.activeElement).toBe(bubble);
  });

  it('toggles from the bubble and closes on Escape', () => {
    const { widget, $ } = mount();
    $('.bubble').click();
    $('.bubble').click();
    expect(widget.isOpen).toBe(false);

    widget.open();
    $('.input').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }),
    );
    expect(widget.isOpen).toBe(false);
    $('.input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(widget.isOpen).toBe(false);
  });

  it('isolates a phone number in an Arabic answer so it is not split or reordered', async () => {
    const { widget, api, $$ } = mount();
    api.chat = fakeApi([answer(['يمكنك الحجز على الرقم: ', '0100 000 0000.'], 'ar')]).chat;
    widget.open();
    await widget.send('تليفونات المكان ؟');
    expect($$('.msg.bot').at(-1)?.firstChild?.textContent).toBe(
      `يمكنك الحجز على الرقم: ${LRI}0100 000 0000${PDI}.`,
    );
  });

  it('streams tokens into an Arabic answer with sources, then announces it', async () => {
    const { widget, api, $, $$ } = mount();
    api.chat = fakeApi([answer(['الكشف ', 'بـ 300 ', 'جنيه.'], 'ar')]).chat;
    widget.open();

    const sending = widget.send('الكشف بكام؟');
    expect($$('.msg.user')[0]?.textContent).toBe('الكشف بكام؟');
    expect($$('.msg.user')[0]?.dir).toBe('rtl');
    expect($('[aria-busy="true"]').textContent).toBe('Typing…');
    await sending;

    const reply = $$('.msg.bot').at(-1);
    expect(reply?.dir).toBe('rtl');
    expect(reply?.firstChild?.textContent).toBe(`الكشف بـ ${LRI}300${PDI} جنيه.`);
    expect(reply?.querySelector('.sources')?.textContent).toBe('Source: prices-2026.pdf');
    // The label follows the UI language even inside a right-to-left answer.
    expect(reply?.querySelector('.sources')?.getAttribute('dir')).toBe('ltr');
    expect($('[aria-live="polite"]').textContent).toBe('الكشف بـ 300 جنيه.');
    expect(sessionStorage.getItem(`docubot:${KEY}:conversation`)).toBe('conv1');
  });

  it('shows tokens while they arrive', async () => {
    const { widget, api, $ } = mount();
    let release: () => void = () => undefined;
    api.chat = () =>
      (async function* () {
        yield { event: 'meta', data: { conversationId: 'c', language: 'en' } };
        yield { event: 'token', data: { text: 'Open ' } };
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        yield { event: 'token', data: { text: '9 to 5.' } };
        yield { event: 'sources', data: [] };
        yield {
          event: 'done',
          data: { messageId: 'm', fallback: false, askEmail: false },
        };
      })();
    const sending = widget.send('Hours?');
    await flush();
    expect($('[aria-busy="true"]').textContent).toBe('Open ');
    release();
    await sending;
    expect($('.msg.bot:last-of-type').firstChild?.textContent).toBe('Open 9 to 5.');
  });

  it('hides the suggested chips after the first message and sends a chip as a question', async () => {
    const { api, $, $$ } = mount();
    const scripted = fakeApi([answer(['300 EGP.'], 'en')]);
    api.chat = scripted.chat;
    expect($('.chips').hidden).toBe(false);

    $$('.chip')[0]?.click();
    await flush();
    await flush();

    expect($('.chips').hidden).toBe(true);
    expect(scripted.calls[0]).toMatchObject({ message: 'الكشف بكام؟' });
    expect(widget?.shadow.activeElement).toBe($('.input'));
  });

  it('sends the visitor id and continues the stored conversation', async () => {
    const { widget, api } = mount();
    const scripted = fakeApi([answer(['a'], 'en'), answer(['b'], 'en')]);
    api.chat = scripted.chat;
    await widget.send('one');
    await widget.send('two');
    const visitorId = localStorage.getItem(`docubot:${KEY}:visitor`);
    expect(scripted.calls[0]).toEqual({ visitorId, message: 'one' });
    expect(scripted.calls[1]).toEqual({ visitorId, conversationId: 'conv1', message: 'two' });
  });

  it('submits the form, ignores blank input and clears the field', async () => {
    const { api, $ } = mount();
    const scripted = fakeApi([answer(['ok'], 'en')]);
    api.chat = scripted.chat;
    const input = $('.input') as HTMLInputElement;
    const form = $('form') as HTMLFormElement;

    input.value = '   ';
    form.requestSubmit();
    expect(scripted.calls).toHaveLength(0);

    input.value = 'Hello';
    form.requestSubmit();
    expect(input.value).toBe('');
    await flush();
    await flush();
    expect(scripted.calls).toHaveLength(1);
  });

  it('shows an error bubble with Retry after a network error, and Retry resends', async () => {
    const { widget, api, $, $$ } = mount();
    const scripted = fakeApi([new ApiError(0), answer(['Back online.'], 'en')]);
    api.chat = scripted.chat;

    await widget.send('Hours?');
    expect($('.msg.error').textContent).toContain('Something went wrong');
    expect($('.msg.error').getAttribute('role')).toBe('alert');

    $('.retry').click();
    await flush();
    await flush();
    await flush();

    expect($$('.msg.error')).toHaveLength(0);
    expect($$('.msg.user')).toHaveLength(1);
    expect($$('.msg.bot').at(-1)?.firstChild?.textContent).toBe('Back online.');
    expect(scripted.calls[1]?.message).toBe('Hours?');
  });

  it('treats a stream that ends without done, or an error event, as an error', async () => {
    const { widget, api, $$ } = mount();
    api.chat = fakeApi([
      [{ event: 'token', data: { text: 'Half' } }],
      [{ event: 'error', data: { code: 'AI_UNAVAILABLE' } }],
    ]).chat;
    await widget.send('a');
    await widget.send('b');
    expect($$('.msg.error')).toHaveLength(2);
  });

  it('shows a friendly localized message on 429 with the wait time', async () => {
    const { widget, api, $ } = mount({ language: 'ar' });
    api.chat = fakeApi([new ApiError(429, 42)]).chat;
    await widget.send('سؤال');
    expect($('.msg.error').textContent).toContain('انتظر 42 ثانية');
  });

  it('falls back to a minute when a 429 has no Retry-After (SSE rate-limit event)', async () => {
    const { widget, api, $ } = mount();
    api.chat = fakeApi([[{ event: 'error', data: { code: 'RATE_LIMITED' } }]]).chat;
    await widget.send('q');
    expect($('.msg.error').textContent).toContain('wait 60 seconds');
  });

  it('starts a new conversation when the stored one is no longer the visitor’s (404)', async () => {
    sessionStorage.setItem(`docubot:${KEY}:conversation`, 'old-conversation');
    const { widget, api, $$ } = mount();
    const scripted = fakeApi([new ApiError(404), answer(['Fresh.'], 'en')]);
    api.chat = scripted.chat;

    await widget.send('Hi');

    expect(scripted.calls[0]?.conversationId).toBe('old-conversation');
    expect(scripted.calls[1]).not.toHaveProperty('conversationId');
    expect($$('.msg.user')).toHaveLength(1);
    expect($$('.msg.bot').at(-1)?.firstChild?.textContent).toBe('Fresh.');
  });

  it('rates an answer, toggles the rating off, and reverts when the request fails', async () => {
    const { widget, api, $$ } = mount();
    api.chat = fakeApi([answer(['Yes.'], 'en')]).chat;
    await widget.send('Q');
    const [up, down] = $$('.rate');
    const visitorId = localStorage.getItem(`docubot:${KEY}:visitor`);

    up?.click();
    await flush();
    expect(api.feedback).toHaveBeenLastCalledWith('msg1', visitorId, 'UP');
    expect(up?.getAttribute('aria-pressed')).toBe('true');

    up?.click();
    await flush();
    expect(api.feedback).toHaveBeenLastCalledWith('msg1', visitorId, 'NONE');
    expect(up?.getAttribute('aria-pressed')).toBe('false');

    api.feedback.mockRejectedValueOnce(new Error('offline'));
    down?.click();
    await flush();
    await flush();
    expect(down?.getAttribute('aria-pressed')).toBe('false');
  });

  it('restores the transcript of this tab and keeps the chips hidden', () => {
    sessionStorage.setItem(
      `docubot:${KEY}:transcript`,
      JSON.stringify([
        { role: 'user', text: 'Hours?' },
        {
          role: 'assistant',
          text: '9 to 5.',
          messageId: 'm1',
          sources: ['faq.txt'],
          feedback: 'UP',
        },
      ]),
    );
    const { $, $$ } = mount();
    expect($$('.msg.user').map((m) => m.textContent)).toEqual(['Hours?']);
    expect($('.sources').textContent).toBe('Source: faq.txt');
    expect($$('.rate')[0]?.getAttribute('aria-pressed')).toBe('true');
    expect($('.chips').hidden).toBe(true);
  });

  it('renders answers as text, never as HTML', async () => {
    const { widget, api, $$ } = mount();
    api.chat = fakeApi([answer(['<img src=x onerror=alert(1)>'], 'en', ['<b>x</b>.pdf'])]).chat;
    await widget.send('<script>alert(1)</script>');
    expect(widget.shadow.querySelector('img, script, b')).toBeNull();
    expect($$('.msg.user')[0]?.textContent).toBe('<script>alert(1)</script>');
  });
});

describe('ChatWidget lead form', () => {
  const FALLBACK_AR = 'مش لاقي المعلومة دي في ملفات العيادة. سيب إيميلك والفريق هيرد عليك.';
  const FALLBACK_EN =
    "I couldn't find this in the clinic's documents. Leave your email and the team will get back to you.";

  function fallback(text: string, askEmail = true): ChatEvent[] {
    return [
      {
        event: 'meta',
        data: { conversationId: 'conv1', language: text === FALLBACK_AR ? 'ar' : 'en' },
      },
      { event: 'token', data: { text } },
      { event: 'sources', data: [] },
      { event: 'done', data: { messageId: 'msg9', fallback: true, askEmail } },
    ];
  }

  async function ask(replies: ChatEvent[][], overrides: Partial<WidgetOptions> = {}) {
    const mounted = mount(overrides);
    mounted.api.chat = fakeApi(replies).chat;
    for (let i = 0; i < replies.length; i++) {
      await mounted.widget.send(`question ${String(i)}`);
    }
    return mounted;
  }

  const submit = (form: HTMLElement) => {
    (form as HTMLFormElement).requestSubmit();
  };

  it('offers an Arabic email form under an Arabic fallback, even in an English widget', async () => {
    const { $ } = await ask([fallback(FALLBACK_AR)]);

    const form = $('.msg.bot:last-child form.lead');
    expect(form.getAttribute('dir')).toBe('rtl');
    expect(form.querySelector('label')?.textContent).toBe('إيميلك');
    expect(form.querySelector('button')?.textContent).toBe('ابعت');
    const input = $('.lead-input') as HTMLInputElement;
    expect(input.type).toBe('email');
    expect(input.dir).toBe('ltr');
    expect(input.getAttribute('autocomplete')).toBe('email');
    expect(input.labels?.[0]?.textContent).toBe('إيميلك');
    // The form sits between the answer text and the rating buttons.
    expect(form.nextElementSibling?.classList.contains('meta')).toBe(true);
  });

  it('labels the form in English under an English fallback', async () => {
    const { $ } = await ask([fallback(FALLBACK_EN)], { language: 'ar' });
    expect($('form.lead label').textContent).toBe('Your email');
    expect($('form.lead button').textContent).toBe('Send');
    expect($('form.lead').getAttribute('dir')).toBe('ltr');
  });

  it('shows no form for normal answers or when the workspace only says sorry', async () => {
    const { widget } = await ask([answer(['9 to 5.'], 'en'), fallback(FALLBACK_EN, false)]);
    expect(widget.shadow.querySelector('form.lead')).toBeNull();
  });

  it('validates the email inline without calling the API', async () => {
    const { $, api } = await ask([fallback(FALLBACK_EN)]);
    const input = $('.lead-input') as HTMLInputElement;

    input.value = 'not-an-email';
    submit($('form.lead'));

    expect(api.lead).not.toHaveBeenCalled();
    expect($('.lead-error').hidden).toBe(false);
    expect($('.lead-error').textContent).toBe('Please enter a valid email.');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    input.dispatchEvent(new Event('input'));
    expect($('.lead-error').hidden).toBe(true);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });

  it('sends the email and replaces the form with the confirmation, kept across reloads', async () => {
    const { $, api, widget } = await ask([fallback(FALLBACK_AR)]);
    ($('.lead-input') as HTMLInputElement).value = ' visitor@example.com ';

    submit($('form.lead'));
    expect(($('.lead-send') as HTMLButtonElement).disabled).toBe(true);
    await flush();

    expect(api.lead).toHaveBeenCalledWith('conv1', expect.any(String), 'visitor@example.com');
    expect(widget.shadow.querySelector('form.lead')).toBeNull();
    expect($('.lead-done').textContent).toBe('تمام! الفريق هيتواصل معاك.');
    expect($('[aria-live="polite"]').textContent).toBe('تمام! الفريق هيتواصل معاك.');

    widget.destroy();
    const again = mount();
    expect(again.widget.shadow.querySelector('form.lead')).toBeNull();
    expect(again.$('.lead-done').textContent).toBe('تمام! الفريق هيتواصل معاك.');
  });

  it('offers one form per conversation', async () => {
    const { $$ } = await ask([fallback(FALLBACK_EN), fallback(FALLBACK_EN)]);
    expect($$('form.lead')).toHaveLength(1);
  });

  it.each([
    [new ApiError(429, 30), 'Please wait 30 seconds'],
    [new ApiError(429), 'Please wait 60 seconds'],
    [new ApiError(400), 'Please enter a valid email.'],
    [new ApiError(409), 'Something went wrong. Please try again.'],
    [new Error('offline'), 'Something went wrong. Please try again.'],
  ])('keeps the form and explains a failed send (%s)', async (failure, message) => {
    const { $, api } = await ask([fallback(FALLBACK_EN)]);
    vi.mocked(api.lead).mockRejectedValueOnce(failure);
    ($('.lead-input') as HTMLInputElement).value = 'visitor@example.com';

    submit($('form.lead'));
    await flush();

    expect($('.lead-error').textContent).toContain(message);
    expect(($('.lead-send') as HTMLButtonElement).disabled).toBe(false);
  });
});
