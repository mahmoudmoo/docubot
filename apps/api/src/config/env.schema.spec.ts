import { EnvSchema, validateEnv } from './env.schema';

const validEnv = {
  NODE_ENV: 'production',
  API_PORT: '4000',
  CORS_ORIGINS: 'http://localhost:3000, https://app.docubot.dev',
  LOG_LEVEL: 'warn',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/docubot',
  AI_PROVIDER: 'gemini',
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
      APP_VERSION: undefined,
    });
  });

  it('applies defaults for optional variables', () => {
    const env = validateEnv({
      CORS_ORIGINS: 'http://localhost:3000',
      DATABASE_URL: 'postgres://localhost/docubot',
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
