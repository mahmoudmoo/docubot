import { isOriginAllowed, pageOrigin } from './allowed-origin';

describe('isOriginAllowed', () => {
  const domains = ['smilecare.example', '*.clinic.example', 'localhost'];

  it.each([
    ['the exact host', 'https://smilecare.example'],
    ['http as well as https', 'http://smilecare.example'],
    ['a non-default port', 'https://smilecare.example:8443'],
    ['localhost on any port', 'http://localhost:5173'],
    ['a wildcard subdomain', 'https://book.clinic.example'],
    ['a deeper wildcard subdomain', 'https://a.b.clinic.example'],
    ['an upper-case origin', 'HTTPS://SMILECARE.EXAMPLE'],
  ])('allows %s', (_label, origin) => {
    expect(isOriginAllowed(origin, domains)).toBe(true);
  });

  it.each([
    ['a missing Origin', undefined],
    ['an empty Origin', ''],
    ['the "null" Origin', 'null'],
    ['a subdomain of an exact entry', 'https://www.smilecare.example'],
    ['the apex of a wildcard entry', 'https://clinic.example'],
    ['a look-alike suffix', 'https://smilecare.example.evil.net'],
    ['a look-alike prefix', 'https://evilclinic.example'],
    ['another scheme', 'ftp://smilecare.example'],
    ['a malformed value', 'not an origin'],
    ['an IP address', 'http://127.0.0.1:5173'],
  ])('rejects %s', (_label, origin) => {
    expect(isOriginAllowed(origin, domains)).toBe(false);
  });

  it('rejects everything when the bot has no allowed domains (fail closed)', () => {
    expect(isOriginAllowed('https://smilecare.example', [])).toBe(false);
  });
});

describe('pageOrigin', () => {
  const headers =
    (values: Record<string, string>) =>
    (name: string): string | undefined =>
      new Map(Object.entries(values)).get(name);

  it('uses the Origin header when the browser sends one', () => {
    expect(
      pageOrigin(
        headers({
          origin: 'https://clinic.example',
          referer: 'https://other.example/page',
          'sec-fetch-site': 'same-origin',
        }),
      ),
    ).toBe('https://clinic.example');
  });

  it("uses the Referer's origin for a same-origin request without Origin (widget on our own host)", () => {
    expect(
      pageOrigin(
        headers({
          referer: 'https://docubot-web.vercel.app/en/demo?x=1',
          'sec-fetch-site': 'same-origin',
        }),
      ),
    ).toBe('https://docubot-web.vercel.app');
  });

  it.each([
    ['no headers at all (curl)', {}],
    ['a Referer without Sec-Fetch-Site', { referer: 'https://clinic.example/' }],
    [
      'a cross-site request without Origin',
      { referer: 'https://clinic.example/', 'sec-fetch-site': 'cross-site' },
    ],
    ['same-origin without a Referer', { 'sec-fetch-site': 'same-origin' }],
    ['a malformed Referer', { referer: 'not a url', 'sec-fetch-site': 'same-origin' }],
  ])('has no page origin for %s', (_label, values) => {
    expect(pageOrigin(headers(values))).toBeUndefined();
  });
});
