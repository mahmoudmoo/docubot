/**
 * Whether a page `Origin` may use a bot, given the bot's `allowedDomains` (normalised by the shared
 * `normalizeAllowedDomain`: bare lowercase hosts, `*.example.com`, or `localhost`).
 *
 * - `example.com` matches exactly that host (not `www.example.com` — owners list both).
 * - `*.example.com` matches any subdomain at any depth, but not the apex `example.com`.
 * - The port is ignored (entries carry none), so `localhost` covers every local dev server.
 * - Only `http:`/`https:` origins count; `null` (sandboxed iframes, `file:`) never matches.
 *
 * Threat: a look-alike such as `example.com.evil.net` or `evilexample.com` must not pass, so
 * wildcards compare whole labels (`.example.com` suffix), never a bare string suffix.
 */
export function isOriginAllowed(
  origin: string | undefined,
  allowedDomains: readonly string[],
): boolean {
  const host = hostOf(origin);
  if (host === undefined) {
    return false;
  }
  return allowedDomains.some((entry) =>
    entry.startsWith('*.') ? host.endsWith(entry.slice(1)) : host === entry,
  );
}

/** Lower-case hostname of an http(s) origin, or undefined. */
function hostOf(origin: string | undefined): string | undefined {
  if (origin === undefined || origin === '' || origin === 'null') {
    return undefined;
  }
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return undefined;
    }
    // `hostname` is already lower-cased and IDN-normalised by the URL parser.
    return url.hostname.replace(/\.$/, '');
  } catch {
    return undefined;
  }
}

/** The request headers {@link pageOrigin} reads. */
export type HeaderReader = (name: string) => string | undefined;

/**
 * The origin of the page that sent a widget request.
 *
 * Normally the `Origin` header. Browsers leave it out of **same-origin** GET requests, though,
 * which is exactly the case when the widget runs on the web app's own host (the public demo page,
 * DOC-24): its `/api` calls go to the page's own origin. For those, and only when the browser
 * itself marks the request `Sec-Fetch-Site: same-origin`, the origin of the `Referer` is used.
 *
 * Why this does not weaken the allow-list: a page on another site always makes these calls
 * cross-origin, so its browser always sends `Origin` (and `Sec-Fetch-Site: cross-site`), and
 * pages can set neither header. Only a non-browser client could fake these headers — and it could
 * fake `Origin` just as well; the rate limits are what cap such clients.
 */
export function pageOrigin(header: HeaderReader): string | undefined {
  const origin = header('origin');
  if (origin !== undefined) {
    return origin;
  }
  const referer = header('referer');
  if (header('sec-fetch-site') !== 'same-origin' || referer === undefined) {
    return undefined;
  }
  try {
    return new URL(referer).origin;
  } catch {
    return undefined;
  }
}
