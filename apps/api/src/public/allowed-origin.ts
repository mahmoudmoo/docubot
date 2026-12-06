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
