import { randomBytes } from 'node:crypto';

import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';

import { CronSecretGuard } from './cron-secret.guard';

import type { AppConfigService } from '../../config/app-config.service';

// Random per run: no secret is committed.
const SECRET = randomBytes(24).toString('hex');

function context(authorization?: string): ExecutionContext {
  const req = { get: (name: string) => (name === 'authorization' ? authorization : undefined) };
  return { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

const guardWith = (secret: string | undefined) =>
  new CronSecretGuard({ get: () => secret } as unknown as AppConfigService);

describe('CronSecretGuard', () => {
  it('allows the Vercel Cron bearer token', () => {
    expect(guardWith(SECRET).canActivate(context(`Bearer ${SECRET}`))).toBe(true);
  });

  it.each([
    ['no header', undefined],
    ['a wrong token', 'Bearer wrong-token'],
    ['the secret without the Bearer scheme', SECRET],
    ['a longer token with the secret as prefix', `Bearer ${SECRET}x`],
  ])('rejects %s', (_label, header) => {
    expect(() => guardWith(SECRET).canActivate(context(header))).toThrow(UnauthorizedException);
  });

  it('rejects everything when CRON_SECRET is not configured (fail closed)', () => {
    expect(() => guardWith(undefined).canActivate(context('Bearer undefined'))).toThrow(
      UnauthorizedException,
    );
  });
});
