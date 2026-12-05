import type { Response } from 'supertest';

export interface ParsedCookie {
  name: string;
  value: string;
  attributes: Record<string, string | true>;
}

/** Parses every `Set-Cookie` header of a response, keyed by cookie name. */
export function setCookies(res: Response): Map<string, ParsedCookie> {
  const header = res.headers['set-cookie'] as unknown;
  const lines = Array.isArray(header) ? (header as string[]) : [];
  const cookies = new Map<string, ParsedCookie>();
  for (const line of lines) {
    const [pair = '', ...rest] = line.split(';').map((part) => part.trim());
    const eq = pair.indexOf('=');
    const attributes: Record<string, string | true> = {};
    for (const attribute of rest) {
      const [key = '', value] = attribute.split('=');
      attributes[key.toLowerCase()] = value ?? true;
    }
    cookies.set(pair.slice(0, eq), {
      name: pair.slice(0, eq),
      value: pair.slice(eq + 1),
      attributes,
    });
  }
  return cookies;
}

/** A browser-like cookie jar: keeps what the API sets, drops what it clears. */
export class CookieJar {
  private readonly values = new Map<string, string>();

  store(res: Response): this {
    for (const cookie of setCookies(res).values()) {
      if (cookie.value === '' || cookie.attributes.expires === 'Thu, 01 Jan 1970 00:00:00 GMT') {
        this.values.delete(cookie.name);
      } else {
        this.values.set(cookie.name, cookie.value);
      }
    }
    return this;
  }

  get(name: string): string | undefined {
    return this.values.get(name);
  }

  set(name: string, value: string): this {
    this.values.set(name, value);
    return this;
  }

  /** `Cookie` request header value (path scoping is ignored: tests target routes directly). */
  header(): string {
    return [...this.values].map(([name, value]) => `${name}=${value}`).join('; ');
  }
}
