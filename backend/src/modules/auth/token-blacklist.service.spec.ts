import { ConfigService } from '@nestjs/config';
import { TokenBlacklistService } from './token-blacklist.service';

describe('TokenBlacklistService L1 Fallback & Lifecycle (Issue #8096)', () => {
  let service: TokenBlacklistService;

  beforeEach(() => {
    const configMock = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    service = new TokenBlacklistService(configMock);
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('remains fail-closed for blacklisted tokens and families even after Redis disconnects', async () => {
    const mockRedis: any = {
      status: 'ready',
      set: jest.fn().mockResolvedValue('OK'),
      exists: jest.fn().mockResolvedValue(1),
      disconnect: jest.fn(),
    };
    (service as any).redisClient = mockRedis;

    await service.blacklistToken('revoked-jwt-1', 3600);
    await service.blacklistFamily('fam-revoked-1', 3600);

    expect(await service.isTokenBlacklisted('revoked-jwt-1')).toBe(true);
    expect(await service.isFamilyBlacklisted('fam-revoked-1')).toBe(true);

    // Simulate Redis disconnect / outage
    mockRedis.status = 'end';
    mockRedis.exists.mockRejectedValue(new Error('Connection closed'));

    expect(await service.isTokenBlacklisted('revoked-jwt-1')).toBe(true);
    expect(await service.isFamilyBlacklisted('fam-revoked-1')).toBe(true);
  });

  it('normalizes non-positive and NaN ttlSeconds before passing to Redis', async () => {
    const mockRedis: any = {
      status: 'ready',
      set: jest.fn().mockResolvedValue('OK'),
      exists: jest.fn().mockResolvedValue(0),
      disconnect: jest.fn(),
    };
    (service as any).redisClient = mockRedis;

    await service.blacklistToken('tok-nan', NaN);
    await service.blacklistFamily('fam-neg', -50);

    expect(mockRedis.set).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/^blacklist:/),
      '1',
      'EX',
      7 * 24 * 3600,
    );
    expect(mockRedis.set).toHaveBeenNthCalledWith(
      2,
      'blacklist:family:fam-neg',
      '1',
      'EX',
      7 * 24 * 3600,
    );
  });

  it('disconnects Redis client cleanly on disconnectRedisClient', () => {
    const mockRedis: any = {
      status: 'ready',
      disconnect: jest.fn(),
    };
    (service as any).redisClient = mockRedis;
    (service as any).disconnectRedisClient();

    expect(mockRedis.disconnect).toHaveBeenCalledTimes(1);
    expect((service as any).redisClient).toBeNull();
  });
});
