// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../auth/auth-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, BotSchema, RotateKeyResponseSchema } from '@docubot/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { BotsRepository } from '../../src/bots/bots.repository';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct-horse-battery';

describe('Bot settings (integration)', () => {
  useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  const send = (method: 'get' | 'patch' | 'post', path: string, jar?: CookieJar) => {
    const agent = request(server());
    const req = (
      method === 'get' ? agent.get(path) : method === 'patch' ? agent.patch(path) : agent.post(path)
    ).set('Origin', ORIGIN);
    return jar ? req.set('Cookie', jar.header()) : req;
  };

  async function signup(email: string): Promise<CookieJar> {
    const res = await request(server())
      .post('/auth/signup')
      .set('Origin', ORIGIN)
      .send({ name: 'Clinic Owner', email, password: PASSWORD })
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

  it.each([
    ['get', '/bot'],
    ['patch', '/bot'],
    ['post', '/bot/rotate-key'],
  ] as const)('%s %s without a session -> 401', async (method, path) => {
    const res = await send(method, path).send({}).expect(401);
    expect(ApiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('GET returns the default bot with a public key', async () => {
    const jar = await signup('get@clinic.example');
    const res = await send('get', '/bot', jar).expect(200);
    const bot = BotSchema.parse(res.body);
    expect(bot.publicKey).toMatch(/^bot_/);
    expect(bot.similarityThreshold).toBe(0.6);
    expect(res.body).not.toHaveProperty('workspaceId');
  });

  it('PATCH updates and persists the settings', async () => {
    const jar = await signup('patch@clinic.example');
    const res = await send('patch', '/bot', jar)
      .send({
        name: ' Smile Assistant ',
        welcomeMessage: 'Hello\nمرحبا',
        color: '#0f766e',
        suggestedQuestions: ['Opening hours?'],
        allowedDomains: ['https://Clinic.example/x', '*.clinic.example'],
        similarityThreshold: 0.75,
      })
      .expect(200);
    expect(res.body).toMatchObject({
      name: 'Smile Assistant',
      welcomeMessage: 'Hello\nمرحبا',
      color: '#0F766E',
      suggestedQuestions: ['Opening hours?'],
      allowedDomains: ['clinic.example', '*.clinic.example'],
      similarityThreshold: 0.75,
    });
    const again = await send('get', '/bot', jar).expect(200);
    expect(again.body).toEqual(res.body);
  });

  it('PATCH with a low-contrast colour -> 400 LOW_CONTRAST and nothing changes', async () => {
    const jar = await signup('contrast@clinic.example');
    const before = (await send('get', '/bot', jar).expect(200)).body as { color: string };
    const res = await send('patch', '/bot', jar).send({ color: '#FFFF00' }).expect(400);
    expect(ApiErrorSchema.parse(res.body).error.code).toBe('LOW_CONTRAST');
    const after = (await send('get', '/bot', jar).expect(200)).body as { color: string };
    expect(after.color).toBe(before.color);
  });

  it.each([
    [{ name: 'A' }],
    [{ suggestedQuestions: ['a', 'b'] }],
    [{ allowedDomains: ['not a domain'] }],
    [{ similarityThreshold: 0.95 }],
  ])('PATCH %j -> 400 VALIDATION_ERROR', async (body) => {
    const jar = await signup(`invalid-${JSON.stringify(body).length}@clinic.example`);
    const res = await send('patch', '/bot', jar).send(body).expect(400);
    expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('PATCH ignores publicKey and other unknown fields (no mass assignment)', async () => {
    const jar = await signup('mass@clinic.example');
    const before = BotSchema.parse((await send('get', '/bot', jar).expect(200)).body);
    await send('patch', '/bot', jar)
      .send({ publicKey: 'bot_hijackedhijacked', workspaceId: 'other', name: 'Fine name' })
      .expect(200);
    const after = BotSchema.parse((await send('get', '/bot', jar).expect(200)).body);
    expect(after.publicKey).toBe(before.publicKey);
    expect(after.name).toBe('Fine name');
  });

  it('is scoped to the caller: one owner never sees or changes another owner’s bot', async () => {
    const alice = await signup('alice@clinic.example');
    const bob = await signup('bob@clinic.example');
    await send('patch', '/bot', alice).send({ name: 'Alice Bot' }).expect(200);

    const bobBot = BotSchema.parse((await send('get', '/bot', bob).expect(200)).body);
    expect(bobBot.name).not.toBe('Alice Bot');
    await send('patch', '/bot', bob).send({ name: 'Bob Bot' }).expect(200);
    const aliceBot = BotSchema.parse((await send('get', '/bot', alice).expect(200)).body);
    expect(aliceBot.name).toBe('Alice Bot');
  });

  it('rotate-key issues a new key and the old one stops resolving', async () => {
    const jar = await signup('rotate@clinic.example');
    const repository = app.get(BotsRepository);
    const oldKey = BotSchema.parse((await send('get', '/bot', jar).expect(200)).body).publicKey;
    await expect(repository.findByPublicKey(oldKey)).resolves.not.toBeNull();

    const res = await send('post', '/bot/rotate-key', jar).expect(200);
    const { publicKey } = RotateKeyResponseSchema.parse(res.body);

    expect(publicKey).not.toBe(oldKey);
    await expect(repository.findByPublicKey(oldKey)).resolves.toBeNull();
    await expect(repository.findByPublicKey(publicKey)).resolves.not.toBeNull();
    expect(BotSchema.parse((await send('get', '/bot', jar).expect(200)).body).publicKey).toBe(
      publicKey,
    );
  });

  it('state-changing routes reject a foreign origin (CSRF guard)', async () => {
    const jar = await signup('csrf@clinic.example');
    await request(server())
      .post('/bot/rotate-key')
      .set('Origin', 'https://evil.example')
      .set('Cookie', jar.header())
      .expect(403);
  });
});
