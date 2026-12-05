// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import './app-env';

import { Body, Controller, type INestApplication, Module, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { z } from 'zod';

import { ApiErrorSchema, HealthResponseSchema } from '@docubot/shared';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Public } from '../src/auth/decorators/public.decorator';
import { createZodDto } from '../src/common/validation/zod-dto';

import type { App } from 'supertest/types';

class EchoDto extends createZodDto(z.object({ name: z.string().min(1) })) {}

/** Test-only route proving the global Zod pipe, error filter and guards are wired. */
@Public()
@Controller('__test')
class EchoController {
  @Post('echo')
  echo(@Body() body: EchoDto): EchoDto {
    return body;
  }
}

@Module({ controllers: [EchoController] })
class EchoModule {}

describe('API (integration)', () => {
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.CORS_ORIGINS =
      'http://localhost:3000, https://docubot-web-*-mahmoud-ashraf2.vercel.app';
    process.env.APP_VERSION = 'int-test-sha';
    process.env.DATABASE_URL = 'postgresql://docubot:docubot@localhost:5432/docubot';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, EchoModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /health', () => {
    it('returns 200 with the shared health contract', async () => {
      const res = await request(server()).get('/health').expect(200);

      expect(HealthResponseSchema.parse(res.body)).toMatchObject({
        status: 'ok',
        version: 'int-test-sha',
      });
    });

    it('sets a request id and security headers', async () => {
      const res = await request(server()).get('/health').expect(200);

      expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBeDefined();
      expect(res.headers['x-powered-by']).toBeUndefined();
    });
  });

  describe('CORS', () => {
    it('allows the configured dashboard origin', async () => {
      const res = await request(server())
        .get('/health')
        .set('Origin', 'http://localhost:3000')
        .expect(200);

      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    });

    it('allows a Vercel preview origin matching a wildcard entry', async () => {
      const preview = 'https://docubot-web-git-feature-x-mahmoud-ashraf2.vercel.app';
      const res = await request(server()).get('/health').set('Origin', preview).expect(200);

      expect(res.headers['access-control-allow-origin']).toBe(preview);
    });

    it.each([
      'https://evil.example',
      'https://docubot-web-x-mahmoud-ashraf2.vercel.app.evil.example',
      'https://evil.docubot-web-x-mahmoud-ashraf2.vercel.app',
    ])('does not allow %s', async (origin) => {
      const res = await request(server()).get('/health').set('Origin', origin);

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('errors', () => {
    it('returns the error envelope for unknown routes', async () => {
      const res = await request(server()).get('/does-not-exist').expect(404);

      const body = ApiErrorSchema.parse(res.body);
      expect(body.error.code).toBe('NOT_FOUND');
      expect(body.error.requestId).toBe(res.headers['x-request-id']);
    });

    it('returns 400 VALIDATION_ERROR for an invalid body', async () => {
      const res = await request(server())
        .post('/__test/echo')
        .set('Origin', 'http://localhost:3000')
        .send({ name: '' })
        .expect(400);

      expect(ApiErrorSchema.parse(res.body).error).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ path: 'name' }],
      });
    });

    it('accepts a valid body and strips unknown keys', async () => {
      const res = await request(server())
        .post('/__test/echo')
        .set('Origin', 'http://localhost:3000')
        .send({ name: 'Mona', isAdmin: true })
        .expect(201);

      expect(res.body).toEqual({ name: 'Mona' });
    });
  });

  describe('CSRF origin check', () => {
    it.each([
      ['without Origin or Referer', {}],
      ['from a foreign origin', { Origin: 'https://evil.example' }],
    ])('rejects a POST %s with 403', async (_case, headers) => {
      const res = await request(server())
        .post('/__test/echo')
        .set(headers)
        .send({ name: 'Mona' })
        .expect(403);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('FORBIDDEN');
    });

    it('accepts a POST whose Referer is an allowed origin', async () => {
      await request(server())
        .post('/__test/echo')
        .set('Referer', 'http://localhost:3000/en/signup')
        .send({ name: 'Mona' })
        .expect(201);
    });
  });

  describe('Swagger', () => {
    it('serves the OpenAPI document with the auth endpoints outside production', async () => {
      const res = await request(server()).get('/docs-json').expect(200);
      const paths = Object.keys((res.body as { paths: Record<string, unknown> }).paths);

      expect(paths).toEqual(
        expect.arrayContaining([
          '/auth/signup',
          '/auth/login',
          '/auth/refresh',
          '/auth/logout',
          '/auth/me',
        ]),
      );
    });
  });
});
