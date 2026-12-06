import { randomBytes } from 'node:crypto';

import { EnvSchema, EXAMPLE_JWT_SECRET, validateEnv } from './env.schema';

// Random per run: no signing secret is ever committed (gitleaks).
const TEST_SECRET = randomBytes(32).toString('hex');

const validEnv = {
  NODE_ENV: 'production',
  API_PORT: '4000',
  CORS_ORIGINS: 'http://localhost:3000, https://app.docubot.dev',
  LOG_LEVEL: 'warn',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/docubot',
  AI_PROVIDER: 'gemini',
  // Placeholder: the Gemini provider is never called in tests.
  GEMINI_API_KEY: 'test-key-not-real',
  JWT_ACCESS_SECRET: TEST_SECRET,
};

describe('validateEnv', () => {
  it('parses a valid environment into typed values', () => {
    expect(validateEnv(validEnv)).toEqual({
      NODE_ENV: 'production',
      API_PORT: 4000,
      CORS_ORIGINS: ['http://localhost:3000', 'https://app.docubot.dev'],
      LOG_LEVEL: 'warn',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/docubot',
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'test-key-not-real',
      GEMINI_EMBEDDING_MODEL: 'gemini-embedding-001',
      GEMINI_CHAT_MODEL: 'gemini-3.5-flash-lite',
      APP_VERSION: undefined,
      JWT_ACCESS_SECRET: TEST_SECRET,
      AUTH_RATE_LIMIT: 5,
      AUTH_COOKIE_PATH_PREFIX: '/api',
      WIDGET_BOT_DAILY_LIMIT: 2000,
      TRUST_PROXY: false,
    });
  });

  it('reads the per-bot widget quota and rejects nonsense', () => {
    expect(validateEnv({ ...validEnv, WIDGET_BOT_DAILY_LIMIT: '500' }).WIDGET_BOT_DAILY_LIMIT).toBe(
      500,
    );
    expect(() => validateEnv({ ...validEnv, WIDGET_BOT_DAILY_LIMIT: '0' })).toThrow(
      /WIDGET_BOT_DAILY_LIMIT/,
    );
  });

  it('applies defaults for optional variables', () => {
    const env = validateEnv({
      CORS_ORIGINS: 'http://localhost:3000',
      DATABASE_URL: 'postgres://localhost/docubot',
      JWT_ACCESS_SECRET: TEST_SECRET,
    });

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      API_PORT: 4000,
      LOG_LEVEL: 'info',
      AI_PROVIDER: 'fake',
    });
  });

  describe('AI_PROVIDER', () => {
    it.each(['development', 'test'])('defaults to the fake provider when NODE_ENV=%s', (mode) => {
      const env = validateEnv({ ...validEnv, NODE_ENV: mode, AI_PROVIDER: undefined });

      expect(env.AI_PROVIDER).toBe('fake');
    });

    it('allows the fake provider outside production', () => {
      expect(validateEnv({ ...validEnv, NODE_ENV: 'test', AI_PROVIDER: 'fake' }).AI_PROVIDER).toBe(
        'fake',
      );
    });

    it('rejects the fake provider in production', () => {
      expect(() => validateEnv({ ...validEnv, AI_PROVIDER: 'fake' })).toThrow(
        /AI_PROVIDER: must be "gemini" when NODE_ENV=production/,
      );
    });

    it('has no default in production, so a missing value fails the boot', () => {
      expect(() => validateEnv({ ...validEnv, AI_PROVIDER: undefined })).toThrow(/AI_PROVIDER/);
    });

    it('rejects an unknown provider', () => {
      expect(() => validateEnv({ ...validEnv, AI_PROVIDER: 'openai' })).toThrow(/AI_PROVIDER/);
    });

    it('requires GEMINI_API_KEY for the gemini provider, without echoing any value', () => {
      expect(() => validateEnv({ ...validEnv, GEMINI_API_KEY: undefined })).toThrow(
        /GEMINI_API_KEY: is required when AI_PROVIDER=gemini/,
      );
    });

    it('rejects a malformed GEMINI_EMBEDDING_MODEL', () => {
      expect(() => validateEnv({ ...validEnv, GEMINI_EMBEDDING_MODEL: '../../evil?x=1' })).toThrow(
        /GEMINI_EMBEDDING_MODEL/,
      );
    });

    it('defaults GEMINI_CHAT_MODEL and rejects a malformed one', () => {
      expect(validateEnv(validEnv).GEMINI_CHAT_MODEL).toBe('gemini-3.5-flash-lite');
      expect(
        validateEnv({ ...validEnv, GEMINI_CHAT_MODEL: 'gemini-3.8-flash' }).GEMINI_CHAT_MODEL,
      ).toBe('gemini-3.8-flash');
      expect(() => validateEnv({ ...validEnv, GEMINI_CHAT_MODEL: 'x/../../y' })).toThrow(
        /GEMINI_CHAT_MODEL/,
      );
    });
  });

  describe('CRON_SECRET', () => {
    it('is optional and must be long enough when set', () => {
      expect(validateEnv(validEnv).CRON_SECRET).toBeUndefined();
      expect(() => validateEnv({ ...validEnv, CRON_SECRET: 'short' })).toThrow(/CRON_SECRET/);
      const secret = randomBytes(24).toString('hex');
      expect(validateEnv({ ...validEnv, CRON_SECRET: secret }).CRON_SECRET).toBe(secret);
    });
  });

  describe('APP_VERSION', () => {
    const sha = '9ffba022330a7801676a3b550d8517300969d15e';

    it('uses APP_VERSION when set', () => {
      expect(
        validateEnv({ ...validEnv, APP_VERSION: sha, VERCEL_GIT_COMMIT_SHA: 'other' }).APP_VERSION,
      ).toBe(sha);
    });

    it("falls back to Vercel's VERCEL_GIT_COMMIT_SHA", () => {
      expect(validateEnv({ ...validEnv, VERCEL_GIT_COMMIT_SHA: sha }).APP_VERSION).toBe(sha);
    });

    it('stays undefined when neither is set', () => {
      expect(validateEnv(validEnv).APP_VERSION).toBeUndefined();
    });

    it.each(['', 'has spaces', '<script>', 'x'.repeat(65)])('rejects %j', (value) => {
      expect(() => validateEnv({ ...validEnv, APP_VERSION: value })).toThrow(/APP_VERSION/);
    });
  });

  describe('auth settings', () => {
    it('requires JWT_ACCESS_SECRET with at least 32 characters', () => {
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET: undefined })).toThrow(
        /JWT_ACCESS_SECRET/,
      );
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET: 'x'.repeat(31) })).toThrow(
        /JWT_ACCESS_SECRET: must be at least 32 characters/,
      );
    });

    it('validates the optional previous secret used during rotation', () => {
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET_PREVIOUS: 'short' })).toThrow(
        /JWT_ACCESS_SECRET_PREVIOUS/,
      );
      expect(
        validateEnv({ ...validEnv, JWT_ACCESS_SECRET_PREVIOUS: 'y'.repeat(32) })
          .JWT_ACCESS_SECRET_PREVIOUS,
      ).toBe('y'.repeat(32));
    });

    it('rejects the .env.example placeholder in production only', () => {
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET: EXAMPLE_JWT_SECRET })).toThrow(
        /JWT_ACCESS_SECRET: is the public .env.example placeholder/,
      );
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'development', JWT_ACCESS_SECRET: EXAMPLE_JWT_SECRET })
          .JWT_ACCESS_SECRET,
      ).toBe(EXAMPLE_JWT_SECRET);
    });

    it('caps AUTH_RATE_LIMIT at 5 in production but lets tests raise it', () => {
      expect(() => validateEnv({ ...validEnv, AUTH_RATE_LIMIT: '100' })).toThrow(/AUTH_RATE_LIMIT/);
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'test', AUTH_RATE_LIMIT: '100' }).AUTH_RATE_LIMIT,
      ).toBe(100);
    });

    it.each(['', '/api', '/proxy/api'])('accepts the cookie path prefix %j', (prefix) => {
      expect(
        validateEnv({ ...validEnv, AUTH_COOKIE_PATH_PREFIX: prefix }).AUTH_COOKIE_PATH_PREFIX,
      ).toBe(prefix);
    });

    it.each(['api', '/api/', '/a;b'])('rejects the cookie path prefix %j', (prefix) => {
      expect(() => validateEnv({ ...validEnv, AUTH_COOKIE_PATH_PREFIX: prefix })).toThrow(
        /AUTH_COOKIE_PATH_PREFIX/,
      );
    });

    it('trusts proxy headers only on the Vercel runtime', () => {
      expect(validateEnv({ ...validEnv, VERCEL: '1' }).TRUST_PROXY).toBe(true);
      expect(validateEnv(validEnv).TRUST_PROXY).toBe(false);
    });
  });

  it('accepts a Vercel preview wildcard in CORS_ORIGINS', () => {
    const env = validateEnv({
      ...validEnv,
      CORS_ORIGINS: 'https://docubot-web.vercel.app,https://docubot-web-*-team.vercel.app',
    });

    expect(env.CORS_ORIGINS).toEqual([
      'https://docubot-web.vercel.app',
      'https://docubot-web-*-team.vercel.app',
    ]);
  });

  it('throws naming DATABASE_URL when it is missing', () => {
    const withoutDb: Partial<typeof validEnv> = { ...validEnv };
    delete withoutDb.DATABASE_URL;

    expect(() => validateEnv(withoutDb)).toThrow(/DATABASE_URL/);
  });

  it('never echoes secret values in the error message', () => {
    const invalid = { ...validEnv, DATABASE_URL: 'mysql://root:SuperSecret@db/prod' };

    expect(() => validateEnv(invalid)).toThrow(/DATABASE_URL/);
    expect(() => validateEnv(invalid)).not.toThrow(/SuperSecret/);
  });

  it.each([
    ['API_PORT', { API_PORT: '70000' }],
    ['API_PORT', { API_PORT: 'abc' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: 'not-a-url' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: ' , ' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: 'https://*.vercel.app' }],
    ['LOG_LEVEL', { LOG_LEVEL: 'verbose' }],
    ['NODE_ENV', { NODE_ENV: 'staging' }],
  ])('rejects an invalid %s', (name, override) => {
    expect(() => validateEnv({ ...validEnv, ...override })).toThrow(name);
  });

  it('exposes the schema for reuse', () => {
    expect(EnvSchema.safeParse(validEnv).success).toBe(true);
  });
});
