import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import { OriginGuard } from '../common/guards/origin.guard';
import { PostgresThrottlerStorage } from '../common/throttler/postgres-throttler.storage';
import { RateLimitModule } from '../common/throttler/rate-limit.module';
import { RateLimitRepository } from '../common/throttler/rate-limit.repository';
import { AppConfigService } from '../config/app-config.service';
import { UsersModule } from '../users/users.module';
import { AuthCookies } from './auth-cookies';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PasswordHasher } from './password-hasher';
import { RefreshTokenRepository } from './refresh-token.repository';
import { TokenService } from './token.service';

const ONE_MINUTE_MS = 60_000;

@Module({
  imports: [
    UsersModule,
    ThrottlerModule.forRootAsync({
      imports: [RateLimitModule],
      inject: [AppConfigService, RateLimitRepository],
      useFactory: (config: AppConfigService, repository: RateLimitRepository) => ({
        throttlers: [{ name: 'default', ttl: ONE_MINUTE_MS, limit: config.get('AUTH_RATE_LIMIT') }],
        storage: new PostgresThrottlerStorage(repository),
        errorMessage: 'Too many attempts. Please wait a minute and try again.',
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthCookies,
    PasswordHasher,
    TokenService,
    RefreshTokenRepository,
    // Order matters: the CSRF origin check runs before authentication.
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
  exports: [AuthService, TokenService, AuthCookies],
})
export class AuthModule {}
