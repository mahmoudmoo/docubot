import type { ChatEvent, WidgetConfig } from '@docubot/shared';
import { isolateInline, isolateLtrRuns } from '@docubot/shared/bidi';

import { ApiError, type ChatRequest } from './api';
import { chatIcon, closeIcon, h, sendIcon } from './dom';
import { format, type Messages, messagesFor, textDirection, type UiLanguage } from './i18n';
import { WIDGET_CSS } from './styles';

import type { StoredMessage, WidgetStorage } from './storage';

/** The API calls the UI makes (an interface so tests can stub the network). */
export interface ChatApi {
  chat: (body: ChatRequest, signal?: AbortSignal) => AsyncIterable<ChatEvent>;
  feedback: (messageId: string, visitorId: string, feedback: string) => Promise<void>;
  lead: (conversationId: string, visitorId: string, email: string) => Promise<void>;
}

export interface WidgetOptions {
  config: WidgetConfig;
  language: UiLanguage;
  /** Whether the host page is right-to-left (the bubble then sits bottom-left). */
  pageRtl: boolean;
  api: ChatApi;
  storage: WidgetStorage;
  container?: HTMLElement;
}

export const HOST_ID = 'docubot-root';
const PANEL_ID = 'docubot-panel';
const MAX_MESSAGE_LENGTH = 1000;
const MAX_EMAIL_LENGTH = 254;
/** Client-side pre-check only (instant feedback); the API validates the email for real. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Feedback = NonNullable<StoredMessage['feedback']>;

/**
 * The chat bubble and panel, rendered into a Shadow DOM so the host page's CSS cannot restyle
 * it and ours cannot leak out. All network text is rendered with `textContent`.
 *
 * The root is `open` on purpose: a `closed` root would not stop host-page scripts (they run in
 * the same realm and could patch `attachShadow` before we load), but it would hide the widget
 * from accessibility checkers (axe), browser translation/extensions and end-to-end tests.
 */
export class ChatWidget {
  readonly host: HTMLDivElement;
  readonly shadow: ShadowRoot;

  private readonly t: Messages;
  private readonly root: HTMLDivElement;
  private readonly bubble: HTMLButtonElement;
  private readonly panel: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private readonly chips: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly live: HTMLDivElement;
  private readonly transcript: StoredMessage[];
  private busy = false;
  /** Direction of the UI language (the sources label follows it, not the answer). */
  private readonly uiDir: 'rtl' | 'ltr';

  constructor(private readonly options: WidgetOptions) {
    const { config, language } = options;
    this.t = messagesFor(language);
    const t = this.t;
    const uiDir = language === 'ar' ? 'rtl' : 'ltr';
    this.uiDir = uiDir;

    this.host = h('div', { id: HOST_ID });
    this.shadow = this.host.attachShadow({ mode: 'open' });
    applyStyles(this.shadow);

    this.list = h('div', { class: 'messages' });
    this.chips = h('div', { class: 'chips', role: 'group', 'aria-label': t.suggestions });
    for (const question of config.suggestedQuestions) {
      const chip = h(
        'button',
        { type: 'button', class: 'chip', dir: textDirection(question) },
        question,
      );
      chip.addEventListener('click', () => {
        // The chips disappear, so keep keyboard focus in the panel for the follow-up question.
        this.input.focus();
        void this.send(question);
      });
      this.chips.append(chip);
    }

    this.input = h('input', {
      class: 'input',
      id: 'docubot-input',
      type: 'text',
      maxlength: String(MAX_MESSAGE_LENGTH),
      autocomplete: 'off',
      placeholder: t.placeholder,
      dir: 'auto',
    });
    this.sendButton = h(
      'button',
      { type: 'submit', class: 'send', 'aria-label': t.send },
      sendIcon(),
    );
    const form = h(
      'form',
      { class: 'composer' },
      h('label', { class: 'sr-only', for: 'docubot-input' }, t.inputLabel),
      this.input,
      this.sendButton,
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.send(this.input.value);
    });

    const closeButton = h(
      'button',
      { type: 'button', class: 'close', 'aria-label': t.closeChat },
      closeIcon(),
    );
    closeButton.addEventListener('click', () => {
      this.close();
    });
    this.live = h('div', { class: 'sr-only', 'aria-live': 'polite' });

    this.panel = h(
      'div',
      {
        class: 'panel',
        id: PANEL_ID,
        role: 'dialog',
        'aria-labelledby': 'docubot-title',
        dir: uiDir,
        lang: language,
        hidden: true,
      },
      h(
        'div',
        { class: 'header' },
        h(
          'div',
          { class: 'titles' },
          h('h2', { class: 'title', id: 'docubot-title', dir: 'auto' }, config.name),
          h(
            'p',
            { class: 'subtitle' },
            format(t.subtitle, { business: isolateInline(config.businessName) }),
          ),
        ),
        closeButton,
      ),
      this.list,
      this.chips,
      form,
      h('p', { class: 'footer' }, t.poweredBy),
      this.live,
    );

    this.bubble = h(
      'button',
      {
        type: 'button',
        class: 'bubble',
        'aria-expanded': 'false',
        'aria-controls': PANEL_ID,
        'aria-label': t.openChat,
      },
      chatIcon(),
    );
    this.bubble.addEventListener('click', () => {
      if (this.isOpen) this.close();
      else this.open();
    });

    this.root = h(
      'div',
      { class: 'root', dir: options.pageRtl ? 'rtl' : 'ltr' },
      this.panel,
      this.bubble,
    );
    // CSSOM, not a style attribute: allowed by strict CSPs without 'unsafe-inline'.
    this.root.style.setProperty('--db-accent', config.color);
    this.root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.isOpen) {
        event.stopPropagation();
        this.close();
      }
    });
    this.shadow.append(this.root);

    // Bilingual welcome messages ("أهلًا…\nHi!…"): each line gets its own direction, so the
    // English line is not laid out right-to-left with its punctuation flipped.
    const welcomeLines = config.welcomeMessage
      .split('\n')
      .map((line) => h('div', { dir: textDirection(line) }, line));
    this.list.append(h('div', { class: 'msg bot welcome' }, ...welcomeLines));
    this.transcript = options.storage.transcript();
    for (const message of this.transcript) {
      this.list.append(this.renderMessage(message));
    }
    this.chips.hidden = this.transcript.length > 0;

    (options.container ?? document.body).append(this.host);
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  /** Opens the panel and moves focus into the question field. */
  open(): void {
    this.panel.hidden = false;
    this.root.classList.add('open');
    this.bubble.setAttribute('aria-expanded', 'true');
    this.bubble.setAttribute('aria-label', this.t.closeChat);
    this.scrollToEnd();
    this.input.focus();
  }

  /** Closes the panel and returns focus to the bubble. */
  close(): void {
    this.panel.hidden = true;
    this.root.classList.remove('open');
    this.bubble.setAttribute('aria-expanded', 'false');
    this.bubble.setAttribute('aria-label', this.t.openChat);
    this.bubble.focus();
  }

  destroy(): void {
    this.host.remove();
  }

  /** Sends a question and streams the answer into a new bot message. */
  async send(raw: string, isRetry = false): Promise<void> {
    const text = raw.trim();
    if (this.busy || text === '' || text.length > MAX_MESSAGE_LENGTH) {
      return;
    }
    this.busy = true;
    this.sendButton.disabled = true;
    if (!isRetry) {
      this.input.value = '';
      this.chips.hidden = true;
      this.addMessage({ role: 'user', text });
    }

    const pending = h('div', { class: 'msg bot', 'aria-busy': 'true' }, this.t.typing);
    this.list.append(pending);
    this.scrollToEnd();

    const { storage } = this.options;
    const conversationId = storage.conversationId();
    try {
      const answer = await this.stream(
        {
          visitorId: storage.visitorId(),
          ...(conversationId === undefined ? {} : { conversationId }),
          message: text,
        },
        pending,
      );
      pending.remove();
      this.addMessage(answer);
      this.live.textContent = answer.text;
    } catch (error) {
      pending.remove();
      if (error instanceof ApiError && error.status === 404 && conversationId !== undefined) {
        // The stored conversation is gone or not ours any more: start a new one transparently.
        storage.setConversationId(undefined);
        this.busy = false;
        await this.send(text, true);
        return;
      }
      this.showError(error, text);
    } finally {
      this.busy = false;
      this.sendButton.disabled = false;
    }
  }

  private async stream(body: ChatRequest, bubble: HTMLElement): Promise<StoredMessage> {
    let text = '';
    let sources: string[] = [];
    let conversationId = '';
    for await (const event of this.options.api.chat(body)) {
      switch (event.event) {
        case 'meta':
          conversationId = event.data.conversationId;
          this.options.storage.setConversationId(conversationId);
          bubble.dir = event.data.language === 'ar' ? 'rtl' : 'ltr';
          break;
        case 'token':
          text += event.data.text;
          bubble.textContent = isolateLtrRuns(text);
          this.scrollToEnd();
          break;
        case 'sources':
          sources = [...new Set(event.data.map((source) => source.documentName))];
          break;
        case 'done': {
          const message: StoredMessage = {
            role: 'assistant',
            text,
            messageId: event.data.messageId,
            sources,
          };
          // One email form per conversation: later fallbacks in it only get the honest answer.
          const offered = this.transcript.some(
            (previous) => previous.lead?.conversationId === conversationId,
          );
          if (event.data.fallback && event.data.askEmail && conversationId !== '' && !offered) {
            message.lead = { conversationId, sent: false };
          }
          return message;
        }
        case 'error':
          throw new ApiError(event.data.code === 'RATE_LIMITED' ? 429 : 503);
        default:
          break;
      }
    }
    // The stream ended without `done`: the connection dropped mid-answer.
    throw new ApiError(0);
  }

  private addMessage(message: StoredMessage): void {
    this.transcript.push(message);
    this.options.storage.setTranscript(this.transcript);
    this.list.append(this.renderMessage(message));
    this.scrollToEnd();
  }

  private renderMessage(message: StoredMessage): HTMLElement {
    const element = h(
      'div',
      {
        class: `msg ${message.role === 'user' ? 'user' : 'bot'}`,
        dir: textDirection(message.text),
      },
      isolateLtrRuns(message.text),
    );
    if (message.lead) {
      element.append(this.renderLead(message, message.lead));
    }
    if (message.role === 'assistant' && message.messageId !== undefined) {
      element.append(this.renderMeta(message));
    }
    return element;
  }

  /**
   * The inline email form under a fallback answer, or its confirmation once sent. Its labels
   * follow the language of the fallback message (an Arabic answer gets an Arabic form even in
   * an English widget); the input itself is always left-to-right, as emails are.
   */
  private renderLead(message: StoredMessage, lead: NonNullable<StoredMessage['lead']>): Node {
    const dir = textDirection(message.text);
    const t = messagesFor(dir === 'rtl' ? 'ar' : 'en');
    const thanks = (): HTMLElement =>
      h('p', { class: 'lead-done', role: 'status', dir }, t.leadThanks);
    if (lead.sent) {
      return thanks();
    }

    const input = h('input', {
      class: 'lead-input',
      id: 'docubot-lead-email',
      type: 'email',
      dir: 'ltr',
      autocomplete: 'email',
      inputmode: 'email',
      maxlength: String(MAX_EMAIL_LENGTH),
      placeholder: 'you@example.com',
      required: true,
      'aria-describedby': 'docubot-lead-error',
    });
    const error = h('p', { class: 'lead-error', id: 'docubot-lead-error', hidden: true });
    const button = h('button', { type: 'submit', class: 'lead-send' }, t.leadSend);
    // `novalidate`: we show our own localized message instead of the browser's bubble.
    const form = h(
      'form',
      { class: 'lead', dir, novalidate: true },
      h('label', { for: 'docubot-lead-email' }, t.leadLabel),
      input,
      error,
      button,
    );
    const showError = (text: string | undefined): void => {
      error.textContent = text ?? '';
      error.hidden = text === undefined;
      if (text === undefined) input.removeAttribute('aria-invalid');
      else input.setAttribute('aria-invalid', 'true');
    };
    input.addEventListener('input', () => {
      showError(undefined);
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const email = input.value.trim();
      if (email.length > MAX_EMAIL_LENGTH || !EMAIL.test(email)) {
        showError(t.leadInvalid);
        input.focus();
        return;
      }
      button.disabled = true;
      const { api, storage } = this.options;
      api.lead(lead.conversationId, storage.visitorId(), email).then(
        () => {
          lead.sent = true;
          storage.setTranscript(this.transcript);
          const done = thanks();
          form.replaceWith(done);
          this.live.textContent = t.leadThanks;
        },
        (failure: unknown) => {
          button.disabled = false;
          const status = failure instanceof ApiError ? failure.status : 0;
          showError(
            status === 400
              ? t.leadInvalid
              : status === 429
                ? format(t.rateLimited, { seconds: (failure as ApiError).retryAfter ?? 60 })
                : t.error,
          );
        },
      );
    });
    return form;
  }

  /** Sources line and 👍/👎 under an answer. */
  private renderMeta(message: StoredMessage): HTMLElement {
    const meta = h('div', { class: 'meta' });
    if (message.sources && message.sources.length > 0) {
      meta.append(
        h(
          'span',
          { class: 'sources', dir: this.uiDir },
          `${this.t.source}: ${message.sources.join('، ')}`,
        ),
      );
    }
    const buttons: [Feedback, string, string][] = [
      ['UP', '👍', this.t.helpful],
      ['DOWN', '👎', this.t.notHelpful],
    ];
    const elements = buttons.map(([value, emoji, label]) => {
      const button = h(
        'button',
        {
          type: 'button',
          class: 'rate',
          'aria-label': label,
          'aria-pressed': String(message.feedback === value),
        },
        emoji,
      );
      button.addEventListener('click', () => void this.rate(message, value, elements));
      return button;
    });
    meta.append(...elements);
    return meta;
  }

  private async rate(
    message: StoredMessage,
    value: Feedback,
    buttons: HTMLButtonElement[],
  ): Promise<void> {
    const previous = message.feedback ?? 'NONE';
    const next: Feedback = previous === value ? 'NONE' : value;
    const show = (feedback: Feedback): void => {
      message.feedback = feedback;
      buttons[0]?.setAttribute('aria-pressed', String(feedback === 'UP'));
      buttons[1]?.setAttribute('aria-pressed', String(feedback === 'DOWN'));
    };
    show(next);
    try {
      await this.options.api.feedback(
        message.messageId ?? '',
        this.options.storage.visitorId(),
        next,
      );
      this.options.storage.setTranscript(this.transcript);
    } catch {
      show(previous);
    }
  }

  private showError(error: unknown, question: string): void {
    const seconds =
      error instanceof ApiError && error.status === 429 ? error.retryAfter : undefined;
    const text =
      error instanceof ApiError && error.status === 429
        ? format(this.t.rateLimited, { seconds: seconds ?? 60 })
        : this.t.error;
    const retry = h('button', { type: 'button', class: 'retry' }, this.t.retry);
    const bubble = h('div', { class: 'msg bot error', role: 'alert' }, text, h('br'), retry);
    retry.addEventListener('click', () => {
      bubble.remove();
      void this.send(question, true);
    });
    this.list.append(bubble);
    this.scrollToEnd();
  }

  private scrollToEnd(): void {
    this.list.scrollTop = this.list.scrollHeight;
  }
}

/** Constructable stylesheets need no `<style>` element (CSP-friendly); older engines get one. */
function applyStyles(shadow: ShadowRoot): void {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(WIDGET_CSS);
    shadow.adoptedStyleSheets = [sheet];
  } catch {
    shadow.append(h('style', {}, WIDGET_CSS));
  }
}
