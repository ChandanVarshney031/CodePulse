import { ExecutionContext } from '@nestjs/common';
import {
  AdaptiveThrottlerGuard,
  FRACTIONAL_TOKEN_BUCKET_LUA,
} from '../guards/adaptive-throttler.guard';
import { IpReputationService } from '../guards/ip-reputation.service';
import { computeLuaScriptSha, executeRedisLuaSha } from './redis-lua.util';
import { RedisService } from './redis.service';

describe('executeRedisLuaSha & AdaptiveThrottlerGuard (#7946)', () => {
  it('reloads script with SCRIPT LOAD on NOSCRIPT and retries EVALSHA', async () => {
    const evalshaMock = jest
      .fn()
      .mockRejectedValueOnce(new Error('NOSCRIPT No matching script'))
      .mockResolvedValueOnce([1, 119, 0]);
    const scriptMock = jest.fn().mockResolvedValueOnce('loaded-sha');

    const res = await executeRedisLuaSha(
      { evalsha: evalshaMock, script: scriptMock },
      FRACTIONAL_TOKEN_BUCKET_LUA,
      computeLuaScriptSha(FRACTIONAL_TOKEN_BUCKET_LUA),
      1,
      'ratelimit:adaptive:127.0.0.1',
      120,
      2,
      1000,
      1,
    );

    expect(res).toEqual([1, 119, 0]);
    expect(scriptMock).toHaveBeenCalledWith(
      'LOAD',
      FRACTIONAL_TOKEN_BUCKET_LUA,
    );
    expect(evalshaMock).toHaveBeenCalledTimes(2);
  });

  it('AdaptiveThrottlerGuard executes token bucket via EVALSHA instead of eval', async () => {
    const evalshaMock = jest.fn().mockResolvedValueOnce([1, 42, 0]);
    const evalMock = jest.fn();
    const mockRedis = {
      getClient: () => ({
        evalsha: evalshaMock,
        eval: evalMock,
      }),
    } as unknown as RedisService;

    const guard = new AdaptiveThrottlerGuard(
      new IpReputationService(),
      mockRedis,
    );
    const headers: Record<string, unknown> = {};
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { 'x-forwarded-for': '127.0.0.1' },
          socket: { remoteAddress: '127.0.0.1' },
        }),
        getResponse: () => ({
          setHeader: (k: string, v: unknown) => {
            headers[k] = v;
          },
        }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(evalMock).not.toHaveBeenCalled();
    expect(evalshaMock).toHaveBeenCalledWith(
      computeLuaScriptSha(FRACTIONAL_TOKEN_BUCKET_LUA),
      1,
      'ratelimit:adaptive:127.0.0.1',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      1,
    );
    expect(headers['X-RateLimit-Remaining']).toBe(42);
  });
});
