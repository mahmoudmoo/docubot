/**
 * `CORS_ORIGINS` entries are exact origins (`https://docubot-web.vercel.app`) or origins with a
 * single `*` inside the first host label (`https://docubot-web-*-mahmoud-ashraf2.vercel.app`), so
 * Vercel preview deployments — whose hostnames contain a per-deploy hash or the branch name — can
 * call the API.
 *
 * Threat: a pattern like `https://*.vercel.app` would let any Vercel user's site read API
 * responses with the visitor's cookies. So the `*` must sit in the first label next to fixed
 * text, the host needs at least three labels, and `*` only ever matches letters, digits and
 * dashes (never a dot, so it cannot reach into another domain).
 */

const LABEL = /^[a-z0-9*-]+$/;
const WILDCARD_TEXT = /^[a-z0-9-]+$/;
/** A first label that is only `*` (optionally next to a dash) is "any subdomain". */
const BARE_WILDCARD_LABEL = /^-?\*-?$/;

function parse(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

/** Whether `value` is an acceptable `CORS_ORIGINS` entry (see the module comment for the rules). */
export function isValidCorsOrigin(value: string): boolean {
  const url = parse(value);
  // `origin === value` rejects paths, trailing slashes, credentials and upper-case hosts.
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin !== value) {
    return false;
  }
  const labels = url.hostname.split('.');
  if (!labels.every((label) => LABEL.test(label))) {
    return false;
  }
  const wildcards = value.split('*').length - 1;
  if (wildcards === 0) {
    return true;
  }
  const [firstLabel = ''] = labels;
  return (
    wildcards === 1 &&
    firstLabel.includes('*') &&
    labels.length >= 3 &&
    !BARE_WILDCARD_LABEL.test(firstLabel)
  );
}

/** Matches `origin` against one validated entry; `*` stands for one or more of `[a-z0-9-]`. */
function matches(entry: string, origin: string): boolean {
  const star = entry.indexOf('*');
  if (star === -1) {
    return entry === origin;
  }
  const prefix = entry.slice(0, star);
  const suffix = entry.slice(star + 1);
  if (origin.length <= prefix.length + suffix.length) {
    return false;
  }
  if (!origin.startsWith(prefix) || !origin.endsWith(suffix)) {
    return false;
  }
  return WILDCARD_TEXT.test(origin.slice(prefix.length, origin.length - suffix.length));
}

/**
 * Builds the predicate behind the `origin` option of `enableCors`.
 * Requests without an `Origin` header (curl, server-to-server) are not CORS requests and pass.
 */
export function createCorsOriginCheck(
  entries: readonly string[],
): (origin: string | undefined) => boolean {
  return (origin) => origin === undefined || entries.some((entry) => matches(entry, origin));
}
