// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../auth/auth-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema } from '@docubot/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const OLD = 'correct-horse-battery';
const NEW = 'a-brand-new-passphrase';

describe('PATCH /account/password (integration)', () => {
  useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  const change = (jar: CookieJar, body: unknown) =>
    request(server())
      .patch('/account/password')
      .set('Origin', ORIGIN)
      .set('Cookie', jar.header())
      .send(body as object);

  const refresh = (jar: CookieJar) =>
    request(server())
      .post('/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${jar.get('refresh_token') ?? ''}`);

  const login = (email: string, password: string) =>
    request(server()).post('/auth/login').set('Origin', ORIGIN).send({ email, password });

  async function signup(email: string): Promise<CookieJar> {
    const res = await request(server())
      .post('/auth/signup')
      .set('Origin', ORIGIN)
      .send({ name: 'Clinic Owner', email, password: OLD })
      .expect(201);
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
  });

  it('without a session -> 401; from a foreign origin -> 403', async () => {
    await request(server())
      .patch('/account/password')
      .set('Origin', ORIGIN)
      .send({ currentPassword: OLD, newPassword: NEW })
      .expect(401);

    const jar = await signup('csrf@clinic.example');
    await request(server())
      .patch('/account/password')
      .set('Origin', 'https://evil.example')
      .set('Cookie', jar.header())
      .send({ currentPassword: OLD, newPassword: NEW })
      .expect(403);
  });

  it('changes the password: other sessions die, the current one keeps working, login uses the new one', async () => {
    const email = 'owner@clinic.example';
    const current = await signup(email);
    const other = new CookieJar().store(await login(email, OLD).expect(200));

    const res = await change(current, { currentPassword: OLD, newPassword: NEW }).expect(204);
    current.store(res);

    // The other device is signed out at its next refresh...
    await refresh(other).expect(401);
    // ...while this device continues with the cookies the change returned.
    await refresh(current).expect(200);
    await request(server()).get('/auth/me').set('Cookie', current.header()).expect(200);

    await login(email, OLD).expect(401);
    await login(email, NEW).expect(200);
  });

  it('wrong current password -> 400 INVALID_CURRENT_PASSWORD (not 401) and nothing changes', async () => {
    const email = 'wrong@clinic.example';
    const jar = await signup(email);

    const res = await change(jar, { currentPassword: 'not-my-password', newPassword: NEW }).expect(
      400,
    );

    expect(ApiErrorSchema.parse(res.body).error.code).toBe('INVALID_CURRENT_PASSWORD');
    await login(email, OLD).expect(200);
    await refresh(jar).expect(200);
  });

  it('a new password equal to the current one -> 400 PASSWORD_UNCHANGED', async () => {
    const jar = await signup('same@clinic.example');

    const res = await change(jar, { currentPassword: OLD, newPassword: OLD }).expect(400);

    expect(ApiErrorSchema.parse(res.body).error.code).toBe('PASSWORD_UNCHANGED');
  });

  it.each([
    [{ currentPassword: OLD, newPassword: 'short' }],
    [{ currentPassword: '', newPassword: NEW }],
    [{ newPassword: NEW }],
    [{}],
  ])('rejects %o with 400 VALIDATION_ERROR', async (body) => {
    const jar = await signup('invalid@clinic.example');
    const res = await change(jar, body).expect(400);
    expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('is limited to 5 attempts per hour per user (and not shared between users)', async () => {
    const jar = await signup('limited@clinic.example');
    const other = await signup('bystander@clinic.example');

    for (let attempt = 0; attempt < 5; attempt++) {
      await change(jar, { currentPassword: 'nope-nope-nope', newPassword: NEW }).expect(400);
    }
    const blocked = await change(jar, { currentPassword: OLD, newPassword: NEW }).expect(429);
    expect(ApiErrorSchema.parse(blocked.body).error.code).toBe('RATE_LIMITED');

    await change(other, { currentPassword: 'nope-nope-nope', newPassword: NEW }).expect(400);
  });
});
