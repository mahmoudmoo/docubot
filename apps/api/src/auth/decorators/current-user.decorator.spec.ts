import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';

import { principalFromContext } from './current-user.decorator';

function contextWith(principal: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ principal }) }),
  } as unknown as ExecutionContext;
}

describe('CurrentUser', () => {
  it('returns the principal attached by JwtAuthGuard', () => {
    const principal = { userId: 'u1', workspaceId: 'w1' };

    expect(principalFromContext(undefined, contextWith(principal))).toBe(principal);
  });

  it('fails closed on a route without authentication', () => {
    expect(() => principalFromContext(undefined, contextWith(undefined))).toThrow(
      UnauthorizedException,
    );
  });
});
