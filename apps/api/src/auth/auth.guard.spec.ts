import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard, type AuthedRequest } from './auth.guard.js';
import type { SessionsService } from './sessions.service.js';

describe('AuthGuard', () => {
  const user = { id: 'u1', email: 'a@b.co', createdAt: new Date() };
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };
  let sessions: { findUser: ReturnType<typeof vi.fn> };
  let guard: AuthGuard;

  const contextFor = (req: Partial<AuthedRequest>) =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => req }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) };
    sessions = { findUser: vi.fn().mockResolvedValue(user) };
    guard = new AuthGuard(
      reflector as unknown as Reflector,
      sessions as unknown as SessionsService,
    );
  });

  it('lets a @Public() route through without a cookie', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    await expect(guard.canActivate(contextFor({ cookies: {} }))).resolves.toBe(true);
    expect(sessions.findUser).not.toHaveBeenCalled();
  });

  it('attaches the user for a live session', async () => {
    const req: Partial<AuthedRequest> = { cookies: { session: 'good' } };
    await expect(guard.canActivate(contextFor(req))).resolves.toBe(true);
    expect(sessions.findUser).toHaveBeenCalledWith('good');
    expect(req.user).toEqual(user);
  });

  it('rejects a request with no cookie', async () => {
    await expect(guard.canActivate(contextFor({ cookies: {} }))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects an unknown, expired or revoked session', async () => {
    sessions.findUser.mockResolvedValue(null);
    await expect(guard.canActivate(contextFor({ cookies: { session: 'gone' } }))).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
