/** Production origin, used when `NEXT_PUBLIC_SITE_URL` is unset (see docs/deploy.md). */
export const DEFAULT_SITE_URL = 'https://docubot-web.vercel.app';

/**
 * The public origin of the web app, used for canonical/`hreflang` URLs, Open Graph and the sitemap.
 * `NEXT_PUBLIC_SITE_URL` (a Vercel *Config* variable, never a secret) overrides the default; a
 * malformed or non-http(s) value is ignored so a typo cannot produce broken absolute URLs.
 */
export function getSiteUrl(raw: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  if (raw === undefined || raw.trim() === '') return DEFAULT_SITE_URL;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return DEFAULT_SITE_URL;
    return url.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}
