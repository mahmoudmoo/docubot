export interface WidgetOptions {
  /** Public bot identifier (not a secret) — Engineering Standards §10. */
  botKey: string;
  /** Element the widget host is appended to. Defaults to `document.body`. */
  container?: HTMLElement;
}

export interface WidgetInstance {
  /** The element hosting the widget's shadow root. */
  readonly host: HTMLElement;
  /** Removes the widget from the page. Safe to call more than once. */
  destroy: () => void;
}

export const HOST_ATTRIBUTE = 'data-docubot-widget';

const BOT_KEY_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

let current: WidgetInstance | undefined;

/**
 * Mounts the widget inside a Shadow DOM root so the host page's CSS cannot
 * restyle it and the widget's CSS cannot leak into the host page.
 *
 * Calling `init` again returns the existing instance instead of mounting twice
 * (site owners often paste the embed snippet in more than one template).
 *
 * @throws Error when `botKey` is missing or malformed.
 */
export function init(options: WidgetOptions): WidgetInstance {
  if (!BOT_KEY_PATTERN.test(options.botKey)) {
    throw new Error('DocuBot: a valid botKey is required');
  }
  if (current) {
    return current;
  }

  const host = document.createElement('div');
  host.setAttribute(HOST_ATTRIBUTE, '');
  // `closed` keeps the host page's scripts from reaching into the widget DOM.
  const shadow = host.attachShadow({ mode: 'closed' });
  const root = document.createElement('div');
  root.setAttribute('data-bot-key', options.botKey);
  shadow.append(root);
  (options.container ?? document.body).append(host);

  const instance: WidgetInstance = {
    host,
    destroy: () => {
      host.remove();
      if (current === instance) {
        current = undefined;
      }
    },
  };
  current = instance;
  return instance;
}
