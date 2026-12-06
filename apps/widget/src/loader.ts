import type { UiLanguage } from './i18n';

export interface LoaderOptions {
  /** The bot's public key (`data-bot`). Public, not a secret. */
  botKey: string;
  /** Forced UI language (`data-lang`); otherwise the bot setting, then the page language. */
  language?: UiLanguage;
  /** Base URL of the API, without trailing slash. */
  apiBase: string;
  /** Origin the script was loaded from (fonts are served from there too). */
  assetOrigin: string;
}

const BOT_KEY = /^bot_[A-Za-z0-9]{16}$/;

/**
 * Reads the embed options from the widget's own `<script>` tag:
 *
 * ```html
 * <script src="https://docubot-web.vercel.app/widget.js" data-bot="bot_…" data-lang="ar" async></script>
 * ```
 *
 * The API base defaults to `<script origin>/api` (the web app proxies `/api/*` to the API) and
 * can be overridden with `data-api`. Returns `undefined` when the tag is missing or invalid, in
 * which case the widget does not render.
 */
export function readLoaderOptions(script: HTMLScriptElement | null): LoaderOptions | undefined {
  if (!script) {
    return undefined;
  }
  const botKey = script.dataset.bot ?? '';
  const scriptUrl = httpUrl(script.src);
  if (!BOT_KEY.test(botKey) || !scriptUrl) {
    return undefined;
  }
  const lang = script.dataset.lang;
  const apiOverride = script.dataset.api === undefined ? undefined : httpUrl(script.dataset.api);
  if (script.dataset.api !== undefined && !apiOverride) {
    return undefined;
  }
  return {
    botKey,
    ...(lang === 'en' || lang === 'ar' ? { language: lang } : {}),
    apiBase: apiOverride
      ? `${apiOverride.origin}${apiOverride.pathname}`.replace(/\/+$/, '')
      : `${scriptUrl.origin}/api`,
    assetOrigin: scriptUrl.origin,
  };
}

/**
 * The widget's `<script>` element. `document.currentScript` is only set while the script runs
 * synchronously, so this must be called at load time; the selector is a fallback for loaders
 * that inject the tag in ways that leave it null.
 */
export function findOwnScript(doc: Document): HTMLScriptElement | null {
  const current = doc.currentScript;
  if (current instanceof HTMLScriptElement) {
    return current;
  }
  return doc.querySelector<HTMLScriptElement>('script[data-bot][src*="widget.js"]');
}

function httpUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}
