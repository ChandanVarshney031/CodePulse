import { Prisma } from '@prisma/client';
import { LeaderboardsService } from './leaderboards.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { Cache } from 'cache-manager';
import type { Queue } from 'bullmq';
import type { GithubSyncService } from './github-sync.service';

describe('LeaderboardsService Parameterized SQL (#7933)', () => {
  const createService = () => {
    const queryRaw = jest.fn();
    const executeRaw = jest.fn().mockResolvedValue(1);
    const queryRawUnsafe = jest.fn();
    const executeRawUnsafe = jest.fn();
    const prisma = {
      $queryRaw: queryRaw,
      $executeRaw: executeRaw,
      $queryRawUnsafe: queryRawUnsafe,
      $executeRawUnsafe: executeRawUnsafe,
      githubUser: { findMany: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;
    const cacheManager = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    } as unknown as Cache;
    const queue = {} as Queue;
    const githubSync = {} as GithubSyncService;

    return {
      service: new LeaderboardsService(prisma, cacheManager, queue, githubSync),
      queryRaw,
      executeRaw,
      queryRawUnsafe,
      executeRawUnsafe,
    };
  };

  it('queries global and India leaderboards via parameterized $queryRaw without $queryRawUnsafe', async () => {
    const { service, queryRaw, queryRawUnsafe } = createService();
    queryRaw.mockResolvedValue([
      { id: 'u1', username: 'alice', score: 2500, rank: 1 },
      { id: 'u2', username: 'bob', score: 2000, rank: 2 },
    ]);

    const globalRes = (await service.getGlobalLeaderboard('alice', 500)) as {
      data: unknown[];
      source: string;
    };
    expect(globalRes.source).toBe('mv_leaderboard_global');
    expect(globalRes.data).toHaveLength(2);
    expect(queryRawUnsafe).not.toHaveBeenCalled();

    const indiaRes = (await service.getIndiaLeaderboard(undefined, 10)) as {
      data: unknown[];
      source: string;
    };
    expect(indiaRes.source).toBe('mv_leaderboard_global');
    expect(indiaRes.data).toHaveLength(2);
    expect(queryRawUnsafe).not.toHaveBeenCalled();

    const firstSql = queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(firstSql.values).toContain('alice');
    expect(firstSql.values).toContain(101); // clamped max limit 100 + 1

    const secondSql = queryRaw.mock.calls[1][0] as Prisma.Sql;
    expect(secondSql.values).toContain('india');
    expect(secondSql.values).toContain(11);
  });

  it('refreshes materialized view via $executeRaw without $executeRawUnsafe', async () => {
    const { service, executeRaw, executeRawUnsafe } = createService();
    const res = await service.refreshMaterializedView('manual');
    expect(res).toEqual({ success: true });
    expect(executeRawUnsafe).not.toHaveBeenCalled();
    expect(executeRaw).toHaveBeenCalledTimes(1);
  });
});
