import { WidgetApi } from './api';
import { type UiLanguage } from './i18n';
import { readLoaderOptions } from './loader';
import { WidgetStorage } from './storage';
import { ChatWidget } from './widget';

/** The one global the widget defines: `window.DocuBot`. */
export interface DocuBotGlobal {
  open(): void;
  close(): void;
}

declare global {
  interface Window {
    DocuBot?: DocuBotGlobal;
  }
}

/** Font files served next to `widget.js` by the web app (see apps/web/scripts/copy-widget.mjs). */
const FONTS: [family: string, file: string, weight: string][] = [
  ['DocuBot Inter', 'inter-latin.woff2', '100 900'],
  ['DocuBot Plex Arabic', 'ibm-plex-sans-arabic-400.woff2', '400'],
  ['DocuBot Plex Arabic', 'ibm-plex-sans-arabic-600.woff2', '600'],
];

/**
 * Starts the widget from its `<script>` tag: reads the embed options, defines
 * `window.DocuBot`, fetches the bot's public config and renders. If anything is missing or the
 * config request fails (unknown key, origin not allowed, API down) nothing is rendered — a
 * broken widget must never break or clutter the customer's page.
 */
export async function boot(script: HTMLScriptElement | null): Promise<ChatWidget | undefined> {
  // Pasting the snippet twice must not mount two widgets.
  if (window.DocuBot) {
    return undefined;
  }
  // Filled in once the widget renders; until then open/close do nothing.
  const mounted: { widget?: ChatWidget } = {};
  window.DocuBot = Object.freeze({
    open: () => {
      mounted.widget?.open();
    },
    close: () => {
      mounted.widget?.close();
    },
  });

  const options = readLoaderOptions(script);
  if (!options) {
    return undefined;
  }
  const api = new WidgetApi(options.apiBase, options.botKey);
  let config;
  try {
    config = await api.config();
  } catch {
    return undefined;
  }
  await domReady();
  registerFonts(options.assetOrigin);
  const language: UiLanguage =
    options.language ?? (config.language === 'auto' ? pageLanguage() : config.language);
  mounted.widget = new ChatWidget({
    config,
    language,
    pageRtl: isPageRtl(),
    api,
    storage: new WidgetStorage(options.botKey),
  });
  return mounted.widget;
}

function pageLanguage(): UiLanguage {
  return document.documentElement.lang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

function isPageRtl(): boolean {
  return (
    document.documentElement.dir.toLowerCase() === 'rtl' ||
    document.body.dir.toLowerCase() === 'rtl' ||
    getComputedStyle(document.documentElement).direction === 'rtl'
  );
}

function domReady(): Promise<void> {
  if (document.readyState !== 'loading') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * Registers our fonts with the page under DocuBot-only family names. `@font-face` rules inside a
 * shadow root are ignored by browsers, so the FontFace API adds them to the document instead —
 * without a `<style>` element, and the page's own fonts are untouched. Files load lazily, only
 * when the widget renders text in them.
 */
function registerFonts(origin: string): void {
  if (typeof FontFace === 'undefined') {
    return;
  }
  for (const [family, file, weight] of FONTS) {
    document.fonts.add(
      new FontFace(family, `url(${origin}/widget-fonts/${file}) format("woff2")`, {
        weight,
        display: 'swap',
      }),
    );
  }
}
