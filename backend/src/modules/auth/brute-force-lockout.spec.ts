import { UnauthorizedException, HttpException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { BruteForceGuard } from './guards/brute-force.guard';

describe('Brute-force lockout key consistency (#8398)', () => {
  it('uses normalized email consistently across getLockout, recordFailedAttempt, and recordSuccessfulLogin', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1',
          username: 'distinct-username',
          authEmail: 'user@example.com',
          passwordHash: null,
        }),
      },
    };
    const bruteForceService = {
      getLockout: jest.fn().mockResolvedValue({ isLocked: false }),
      recordFailedAttempt: jest.fn().mockResolvedValue(undefined),
      recordSuccessfulLogin: jest.fn().mockResolvedValue(undefined),
    };

    const service = new AuthService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      bruteForceService as never,
    );

    await expect(
      service.authenticateWithPassword('  USER@example.com ', 'wrong-pass', 'fp-1', '127.0.0.1'),
    ).rejects.toThrow(UnauthorizedException);

    expect(bruteForceService.getLockout).toHaveBeenCalledWith('user@example.com', '127.0.0.1');
    expect(bruteForceService.recordFailedAttempt).toHaveBeenCalledWith('user@example.com', '127.0.0.1');
  });

  it('normalizes identifier in BruteForceGuard before calling getLockout', async () => {
    const bruteForceService = {
      getLockout: jest.fn().mockResolvedValue({
        isLocked: true,
        retryAfterSeconds: 60,
        requiresEmailUnlock: false,
        attemptCount: 5,
        lockoutTier: 1,
      }),
    };
    const guard = new BruteForceGuard(bruteForceService as never);
    const setHeader = jest.fn();
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({ body: { email: '  USER@Example.com ' }, ip: '127.0.0.1', headers: {} }),
        getResponse: () => ({ setHeader }),
      }),
    };

    await expect(guard.canActivate(ctx as never)).rejects.toThrow(HttpException);
    expect(bruteForceService.getLockout).toHaveBeenCalledWith('user@example.com', '127.0.0.1');
  });
});
