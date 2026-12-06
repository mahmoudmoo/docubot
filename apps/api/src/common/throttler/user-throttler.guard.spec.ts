import { UserThrottlerGuard } from './user-throttler.guard';

import type { Reflector } from '@nestjs/core';
import type { ThrottlerStorage } from '@nestjs/throttler';

/** Exposes the protected tracker for the test. */
class TestableGuard extends UserThrottlerGuard {
  tracker(req: Record<string, unknown>): Promise<string> {
    return this.getTracker(req);
  }
}

describe('UserThrottlerGuard', () => {
  const guard = new TestableGuard([], {} as ThrottlerStorage, Object.create(null) as Reflector);

  it('tracks signed-in requests by user, so one user cannot dodge the limit by changing IP', async () => {
    await expect(
      guard.tracker({ principal: { userId: 'u1', workspaceId: 'ws' }, ip: '1.2.3.4' }),
    ).resolves.toBe('user:u1');
  });

  it('falls back to the IP without a principal', async () => {
    await expect(guard.tracker({ ip: '1.2.3.4' })).resolves.toBe('ip:1.2.3.4');
    await expect(guard.tracker({})).resolves.toBe('ip:unknown');
  });
});
