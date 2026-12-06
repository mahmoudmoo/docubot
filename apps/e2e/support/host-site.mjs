/**
 * A stand-in "customer website" for the widget E2E spec (DOC-17): a plain HTML page with the
 * install snippet, served from its own origin. Reached as `http://localhost:5173` (in the bot's
 * allowed domains) and `http://127.0.0.1:5173` (not allowed). It must be a real local server:
 * Chrome's local-network-access rules block a page that is not itself on loopback from loading
 * `widget.js` from `localhost:3000`.
 *
 * GET /?bot=<publicKey>&lang=en|ar — the page; GET /health — readiness for Playwright.
 */
import { createServer } from 'node:http';
import process from 'node:process';
import { URL } from 'node:url';

const port = Number(process.env.HOST_SITE_PORT ?? 5173);
const widgetSrc = process.env.WIDGET_SRC ?? 'http://localhost:3000/widget.js';
const BOT_KEY = /^bot_[A-Za-z0-9]{16}$/;

function page(bot, lang) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  return [
    '<!doctype html>',
    `<html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><title>Smile Care</title>`,
    // A hostile stylesheet: none of it may reach the widget inside its shadow root.
    '<style>* { color: rgb(255, 0, 0) !important; font-family: serif !important; }</style>',
    '</head><body><main><h1>Smile Care Dental Clinic</h1></main>',
    `<script src="${widgetSrc}" data-bot="${bot}" async></script>`,
    '</body></html>',
  ].join('');
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://host-site');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
    return;
  }
  const bot = url.searchParams.get('bot') ?? '';
  const lang = url.searchParams.get('lang') === 'ar' ? 'ar' : 'en';
  // Only a well-formed key is echoed into the page (no markup injection, even in a test server).
  if (url.pathname !== '/' || !BOT_KEY.test(bot)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(bot, lang));
}).listen(port);
