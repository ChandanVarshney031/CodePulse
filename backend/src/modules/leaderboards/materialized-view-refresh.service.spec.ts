import { Prisma } from '@prisma/client';
import {
  MaterializedViewRefreshService,
  type AllowedLeaderboardView,
} from './materialized-view-refresh.service';
import type { PrismaService } from '../../prisma/prisma.service';

describe('MaterializedViewRefreshService (#7934)', () => {
  it('executes concurrent refresh via parameterized $executeRaw without $executeRawUnsafe', async () => {
    const executeRaw = jest.fn().mockResolvedValue(1);
    const executeRawUnsafe = jest.fn();
    const service = new MaterializedViewRefreshService({
      $executeRaw: executeRaw,
      $executeRawUnsafe: executeRawUnsafe,
    } as unknown as PrismaService);

    const result = await service.executeConcurrentRefresh('manual');

    expect(result.success).toBe(true);
    expect(result.concurrent).toBe(true);
    expect(executeRawUnsafe).not.toHaveBeenCalled();
    expect(executeRaw).toHaveBeenCalledTimes(1);
    const sqlArg = executeRaw.mock.calls[0][0] as Prisma.Sql;
    expect(sqlArg.strings.join('')).toContain(
      'REFRESH MATERIALIZED VIEW CONCURRENTLY',
    );
  });

  it('falls back to non-concurrent $executeRaw refresh on failure', async () => {
    const executeRaw = jest
      .fn()
      .mockRejectedValueOnce(new Error('not populated'))
      .mockResolvedValueOnce(1);
    const service = new MaterializedViewRefreshService({
      $executeRaw: executeRaw,
    } as unknown as PrismaService);

    const result = await service.executeConcurrentRefresh('cron');

    expect(result.success).toBe(true);
    expect(result.concurrent).toBe(false);
    expect(executeRaw).toHaveBeenCalledTimes(2);
  });

  it('rejects views outside READONLY_ALLOWED_VIEWS allowlist', async () => {
    const executeRaw = jest.fn();
    const service = new MaterializedViewRefreshService({
      $executeRaw: executeRaw,
    } as unknown as PrismaService);

    await expect(
      service.executeConcurrentRefresh(
        'manual',
        'users; DROP TABLE users;' as unknown as AllowedLeaderboardView,
      ),
    ).rejects.toThrow(/Disallowed materialized view/);
    expect(executeRaw).not.toHaveBeenCalled();
  });
});
