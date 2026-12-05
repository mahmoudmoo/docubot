// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import './auth-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, AuthSessionSchema } from '@docubot/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { useTestDatabase } from '../db';
import { createUser, createWorkspace } from '../factories';
import { CookieJar, setCookies } from './cookies';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct-horse-battery';

describe('Auth (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  /** Every response body of the run, to prove none ever carries a password hash. */
  const bodies: unknown[] = [];

  const post = (path: string, jar?: CookieJar) => {
    const req = request(server()).post(path).set('Origin', ORIGIN);
    return jar ? req.set('Cookie', jar.header()) : req;
  };
  const me = (jar: CookieJar) => request(server()).get('/auth/me').set('Cookie', jar.header());
  const record = <T extends { body: unknown }>(res: T): T => {
    bodies.push(res.body);
    return res;
  };

  async function signup(email = 'owner@clinic.example'): Promise<CookieJar> {
    const res = record(
      await post('/auth/signup')
        .send({ name: 'Clinic Owner', email, password: PASSWORD })
        .expect(201),
    );
    return new CookieJar().store(res);
  }

  async function login(email = 'owner@clinic.example'): Promise<CookieJar> {
    const res = record(await post('/auth/login').send({ email, password: PASSWORD }).expect(200));
    return new CookieJar().store(res);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    // Standards §10: no response may ever expose a password hash.
    expect(JSON.stringify(bodies)).not.toMatch(/passwordHash|\$argon2/);
  });

  describe('POST /auth/signup', () => {
    it('creates user, workspace (step 1) and default bot, and returns the session', async () => {
      const res = record(
        await post('/auth/signup')
          .send({ name: ' Clinic Owner ', email: ' Owner@Clinic.EXAMPLE ', password: PASSWORD })
          .expect(201),
      );

      const session = AuthSessionSchema.parse(res.body);
      expect(session.user).toEqual({
        id: expect.any(String) as unknown,
        email: 'owner@clinic.example',
        name: 'Clinic Owner',
      });
      expect(session.workspace).toMatchObject({ onboardingStep: 1, onboardingCompletedAt: null });

      const stored = await db.prisma.user.findUniqueOrThrow({
        where: { email: 'owner@clinic.example' },
        include: { workspace: { include: { bot: true } } },
      });
      expect(stored.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(stored.workspace?.bot).toMatchObject({
        name: 'Assistant',
        color: '#4F46E5',
        publicKey: expect.stringMatching(/^bot_[A-Za-z0-9]{16}$/) as unknown,
      });
      expect(stored.workspace?.bot?.welcomeMessage).toMatch(/[؀-ۿ]/);
    });

    it('rejects a duplicate email (any case) with a generic 409', async () => {
      await signup();
      const res = record(
        await post('/auth/signup')
          .send({ name: 'Someone', email: 'OWNER@clinic.example', password: PASSWORD })
          .expect(409),
      );

      const { error } = ApiErrorSchema.parse(res.body);
      expect(error.code).toBe('CONFLICT');
      expect(error.message).not.toContain('owner@clinic.example');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it.each([
      ['a short password', { password: 'short' }],
      ['an invalid email', { email: 'nope' }],
      ['a one-letter name', { name: 'A' }],
    ])('returns 400 for %s', async (_case, override) => {
      const res = record(
        await post('/auth/signup')
          .send({ name: 'Clinic Owner', email: 'a@b.example', password: PASSWORD, ...override })
          .expect(400),
      );

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('session cookies', () => {
    it('are HttpOnly, SameSite, correctly scoped and not Secure over plain HTTP in tests', async () => {
      const res = record(
        await post('/auth/signup')
          .send({ name: 'Clinic Owner', email: 'a@b.example', password: PASSWORD })
          .expect(201),
      );
      const cookies = setCookies(res);

      expect(cookies.get('access_token')?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Lax',
        path: '/',
        'max-age': '900',
      });
      expect(cookies.get('refresh_token')?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Strict',
        path: '/api/auth',
        'max-age': String(7 * 24 * 3600),
      });
      expect(cookies.get('access_token')?.attributes.secure).toBeUndefined();
      expect(cookies.get('refresh_token')?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });
  });

  describe('full cookie flow', () => {
    it('signup → me → refresh → logout → me (401)', async () => {
      const jar = await signup();

      const meRes = record(await me(jar).expect(200));
      expect(AuthSessionSchema.parse(meRes.body).user.email).toBe('owner@clinic.example');

      const oldRefresh = jar.get('refresh_token');
      const refreshRes = record(await post('/auth/refresh', jar).expect(200));
      expect(AuthSessionSchema.parse(refreshRes.body).user.email).toBe('owner@clinic.example');
      jar.store(refreshRes);
      // Rotation: both cookies are re-issued, the refresh token changes.
      expect(setCookies(refreshRes).has('access_token')).toBe(true);
      expect(jar.get('refresh_token')).not.toBe(oldRefresh);
      await me(jar).expect(200);
      const lastRefresh = jar.get('refresh_token') ?? '';

      const logoutRes = await post('/auth/logout', jar).expect(204);
      jar.store(logoutRes);
      expect(jar.get('access_token')).toBeUndefined();
      expect(jar.get('refresh_token')).toBeUndefined();

      const after = record(await me(jar).expect(401));
      expect(ApiErrorSchema.parse(after.body).error.code).toBe('UNAUTHORIZED');

      // The revoked refresh token is dead too.
      const replay = new CookieJar().set('refresh_token', lastRefresh);
      await post('/auth/refresh', replay).expect(401);
    });

    it('stores only the SHA-256 of refresh tokens', async () => {
      const jar = await signup();
      const raw = jar.get('refresh_token') ?? '';

      const rows = await db.prisma.refreshToken.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(rows[0]?.tokenHash).not.toContain(raw);
    });

    it('logout without a session still answers 204 and clears cookies', async () => {
      const res = await post('/auth/logout').expect(204);

      expect(setCookies(res).get('refresh_token')?.attributes.expires).toBeDefined();
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      await signup();
    });

    it('logs in with any-case email and returns the session', async () => {
      const res = record(
        await post('/auth/login')
          .send({ email: 'OWNER@clinic.example', password: PASSWORD })
          .expect(200),
      );

      expect(AuthSessionSchema.parse(res.body).user.email).toBe('owner@clinic.example');
      expect(setCookies(res).has('access_token')).toBe(true);
    });

    it('answers wrong password and unknown email identically with INVALID_CREDENTIALS', async () => {
      const wrong = record(
        await post('/auth/login')
          .send({ email: 'owner@clinic.example', password: 'nope' })
          .expect(401),
      );
      const unknown = record(
        await post('/auth/login')
          .send({ email: 'ghost@clinic.example', password: 'nope' })
          .expect(401),
      );

      const a = ApiErrorSchema.parse(wrong.body).error;
      const b = ApiErrorSchema.parse(unknown.body).error;
      expect(a.code).toBe('INVALID_CREDENTIALS');
      expect({ code: b.code, message: b.message }).toEqual({ code: a.code, message: a.message });
      expect(wrong.headers['set-cookie']).toBeUndefined();
    });

    it('returns 400 for a missing password', async () => {
      await post('/auth/login').send({ email: 'owner@clinic.example' }).expect(400);
    });

    it('rate limits to 5 attempts per minute per IP with 429 and Retry-After', async () => {
      for (let i = 0; i < 5; i++) {
        await post('/auth/login')
          .send({ email: 'owner@clinic.example', password: 'nope' })
          .expect(401);
      }
      const res = record(
        await post('/auth/login')
          .send({ email: 'owner@clinic.example', password: PASSWORD })
          .expect(429),
      );

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);
      // Counters live in Postgres (serverless-safe), keyed by a hash rather than the raw IP.
      const buckets = await db.prisma.rateLimitBucket.findMany();
      expect(buckets.length).toBeGreaterThan(0);
      expect(buckets.every((bucket) => /^[0-9a-f]{64}$/.test(bucket.key))).toBe(true);
    });
  });

  describe('refresh token reuse detection', () => {
    it('a reused refresh token gets 401 and revokes every session of the user', async () => {
      const first = await signup();
      const second = await login();
      const stolen = first.get('refresh_token') ?? '';

      first.store(await post('/auth/refresh', first).expect(200));
      const replay = new CookieJar().set('refresh_token', stolen);
      await post('/auth/refresh', replay).expect(401);

      // Both the rotated session and the unrelated second session are now dead.
      await post('/auth/refresh', first).expect(401);
      await post('/auth/refresh', second).expect(401);
      const live = await db.prisma.refreshToken.count({ where: { revokedAt: null } });
      expect(live).toBe(0);
    });

    it('rejects a refresh without a cookie or with garbage, and clears cookies', async () => {
      await post('/auth/refresh').expect(401);
      const res = await post(
        '/auth/refresh',
        new CookieJar().set('refresh_token', 'garbage'),
      ).expect(401);
      expect(setCookies(res).get('access_token')?.attributes.expires).toBeDefined();
    });
  });

  describe('GET /auth/me', () => {
    it('returns 401 without a cookie or with a forged token', async () => {
      await request(server()).get('/auth/me').expect(401);
      const unsigned = [{ alg: 'none' }, { sub: 'x', wid: 'y' }]
        .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
        .join('.');
      await me(new CookieJar().set('access_token', `${unsigned}.`)).expect(401);
    });

    it('scopes the session to the token owner (tenant isolation)', async () => {
      const passwordHash = await new PasswordHasher().hash(PASSWORD);
      const other = await createUser(db.prisma, { email: 'other@clinic.example', passwordHash });
      const otherWorkspace = await createWorkspace(db.prisma, { ownerId: other.id });
      const mine = await signup();

      const res = AuthSessionSchema.parse((await me(mine).expect(200)).body);
      expect(res.workspace.id).not.toBe(otherWorkspace.id);
      const theirs = AuthSessionSchema.parse(
        (await me(await login('other@clinic.example')).expect(200)).body,
      );
      expect(theirs.workspace.id).toBe(otherWorkspace.id);
    });
  });

  describe('CSRF', () => {
    it('rejects state-changing auth calls from a foreign origin with 403', async () => {
      await request(server())
        .post('/auth/login')
        .set('Origin', 'https://evil.example')
        .send({ email: 'owner@clinic.example', password: PASSWORD })
        .expect(403);
      await request(server()).post('/auth/logout').expect(403);
    });
  });
});
