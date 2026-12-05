import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { AppConfigService } from './config/app-config.service';

async function bootstrap(): Promise<void> {
  // `bufferLogs` holds Nest's boot logs until the pino logger is attached, so
  // every line (startup included) is structured JSON. Nest types its options as
  // a class, so any options object trips this rule; the object is the documented API.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  configureApp(app);
  // SIGTERM (instance shutdown, Ctrl+C) runs onModuleDestroy hooks, e.g. closing the DB pool.
  app.enableShutdownHooks();
  // On Vercel this file is the function entrypoint: the runtime intercepts listen() and routes
  // requests to the app, so the same bootstrap serves local dev and serverless (docs/deploy.md).
  await app.listen(app.get(AppConfigService).get('API_PORT'));
}

void bootstrap();
