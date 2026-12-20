import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

export interface UserEntity {
  id: string;
  username: string;
  name: string | null;
  email: string | null;
  avatar: string | null;
  bio: string | null;
  location: string | null;
  company: string | null;
  isOnline: boolean;
}

export interface TeamMetrics {
  totalRepositories: number;
  totalStars: number;
  battlesWon: number;
  badgeCount: number;
}

const USER_ENTITY_SELECT = {
  id: true,
  username: true,
  name: true,
  email: true,
  avatar: true,
  bio: true,
  location: true,
  company: true,
  isOnline: true,
} as const;

const EMPTY_TEAM_METRICS: TeamMetrics = {
  totalRepositories: 0,
  totalStars: 0,
  battlesWon: 0,
  badgeCount: 0,
};

/**
 * Coalesces concurrent loads within the same microtask tick without retaining
 * stale records across separate requests on singleton NestJS providers.
 */
class MicrotaskBatchLoader<K, V> {
  private pending = new Map<
    string,
    {
      key: K;
      promise: Promise<V>;
      resolve: (val: V) => void;
      reject: (err: unknown) => void;
    }
  >();
  private scheduled = false;

  constructor(
    private readonly batchFn: (keys: readonly K[]) => Promise<V[]>,
    private readonly keySerializer: (key: K) => string = (k) => String(k),
  ) {}

  load(key: K): Promise<V> {
    const cacheKey = this.keySerializer(key);
    const existing = this.pending.get(cacheKey);
    if (existing) {
      return existing.promise;
    }

    let resolve!: (val: V) => void;
    let reject!: (err: unknown) => void;
    const promise = new Promise<V>((res, rej) => {
      resolve = res;
      reject = rej;
    });

    this.pending.set(cacheKey, { key, promise, resolve, reject });
    if (!this.scheduled) {
      this.scheduled = true;
      queueMicrotask(() => {
        void this.dispatch();
      });
    }
    return promise;
  }

  loadMany(keys: readonly K[]): Promise<V[]> {
    return Promise.all(keys.map((key) => this.load(key)));
  }

  private async dispatch(): Promise<void> {
    const batch = Array.from(this.pending.values());
    this.pending.clear();
    this.scheduled = false;

    if (batch.length === 0) return;

    try {
      const results = await this.batchFn(batch.map((item) => item.key));
      if (results.length !== batch.length) {
        throw new Error(
          `Batch loader returned ${results.length} results for ${batch.length} keys`,
        );
      }
      batch.forEach((item, index) => item.resolve(results[index]));
    } catch (error) {
      batch.forEach((item) => item.reject(error));
    }
  }
}

@Injectable()
export class UserResolver {
  private readonly userLoader: MicrotaskBatchLoader<string, UserEntity | null>;
  private readonly teamMetricsLoader: MicrotaskBatchLoader<string, TeamMetrics>;

  constructor(@Optional() private readonly prisma?: PrismaService) {
    this.userLoader = new MicrotaskBatchLoader<string, UserEntity | null>(
      async (keys: readonly string[]) => {
        if (!this.prisma) {
          return keys.map(() => null);
        }
        const uniqueKeys = Array.from(new Set(keys));
        const users = await this.prisma.user.findMany({
          where: {
            OR: [
              { id: { in: uniqueKeys } },
              { username: { in: uniqueKeys } },
            ],
          },
          select: USER_ENTITY_SELECT,
        });
        const map = new Map<string, UserEntity>();
        for (const u of users) {
          map.set(u.id, u as UserEntity);
          map.set(u.username, u as UserEntity);
        }
        return keys.map((key) => map.get(key) ?? null);
      },
    );

    this.teamMetricsLoader = new MicrotaskBatchLoader<string, TeamMetrics>(
      async (userIds: readonly string[]) => this.loadTeamMetricsBatch(userIds),
    );
  }

  async developerProfile(username: string): Promise<UserEntity | null> {
    return this.userLoader.load(username);
  }

  async developers(usernames: string[]): Promise<Array<UserEntity | null>> {
    return this.userLoader.loadMany(usernames);
  }

  async teamMetrics(userId: string): Promise<TeamMetrics> {
    return this.teamMetricsLoader.load(userId);
  }

  async teamMetricsMany(userIds: string[]): Promise<TeamMetrics[]> {
    return this.teamMetricsLoader.loadMany(userIds);
  }

  private async loadTeamMetricsBatch(
    userIds: readonly string[],
  ): Promise<TeamMetrics[]> {
    if (!this.prisma || userIds.length === 0) {
      return userIds.map(() => ({ ...EMPTY_TEAM_METRICS }));
    }

    const uniqueIds = Array.from(new Set(userIds));
    const repoDelegate = this.prisma.repository as unknown as {
      groupBy?: (args: Record<string, unknown>) => Promise<
        Array<{
          userId: string;
          _count: { _all: number };
          _sum: { stars: number | null };
        }>
      >;
      findMany: (args: Record<string, unknown>) => Promise<
        Array<{ userId?: string; stars?: number | null }>
      >;
    };
    const battleDelegate = this.prisma.battle as unknown as {
      groupBy?: (args: Record<string, unknown>) => Promise<
        Array<{ winnerId: string | null; _count: { _all: number } }>
      >;
      findMany?: (args: Record<string, unknown>) => Promise<
        Array<{ winnerId?: string | null }>
      >;
      count: (args: Record<string, unknown>) => Promise<number>;
    };
    const badgeDelegate = this.prisma.userBadge as unknown as {
      groupBy?: (args: Record<string, unknown>) => Promise<
        Array<{ userId: string; _count: { _all: number } }>
      >;
      findMany?: (args: Record<string, unknown>) => Promise<
        Array<{ userId?: string }>
      >;
      count: (args: Record<string, unknown>) => Promise<number>;
    };

    if (
      typeof repoDelegate?.groupBy === 'function' &&
      typeof battleDelegate?.groupBy === 'function' &&
      typeof badgeDelegate?.groupBy === 'function'
    ) {
      const [repoStats, battleStats, badgeStats] = await Promise.all([
        repoDelegate.groupBy({
          by: ['userId'],
          where: { userId: { in: uniqueIds } },
          _count: { _all: true },
          _sum: { stars: true },
        }),
        battleDelegate.groupBy({
          by: ['winnerId'],
          where: { winnerId: { in: uniqueIds } },
          _count: { _all: true },
        }),
        badgeDelegate.groupBy({
          by: ['userId'],
          where: { userId: { in: uniqueIds } },
          _count: { _all: true },
        }),
      ]);

      const repoMap = new Map<string, { count: number; stars: number }>();
      for (const row of repoStats) {
        repoMap.set(row.userId, {
          count: row._count?._all ?? 0,
          stars: row._sum?.stars ?? 0,
        });
      }

      const battleMap = new Map<string, number>();
      for (const row of battleStats) {
        if (row.winnerId) {
          battleMap.set(row.winnerId, row._count?._all ?? 0);
        }
      }

      const badgeMap = new Map<string, number>();
      for (const row of badgeStats) {
        badgeMap.set(row.userId, row._count?._all ?? 0);
      }

      return userIds.map((uid) => {
        const repos = repoMap.get(uid);
        return {
          totalRepositories: repos?.count ?? 0,
          totalStars: repos?.stars ?? 0,
          battlesWon: battleMap.get(uid) ?? 0,
          badgeCount: badgeMap.get(uid) ?? 0,
        };
      });
    }

    // Fallback for test mocks that implement findMany/count without groupBy
    if (uniqueIds.length === 1) {
      const singleId = uniqueIds[0];
      const [repos, battlesWon, badges] = await Promise.all([
        repoDelegate.findMany({ where: { userId: singleId } }),
        battleDelegate.count({ where: { winnerId: singleId } }),
        badgeDelegate.count({ where: { userId: singleId } }),
      ]);
      const totalStars = repos.reduce((acc, r) => acc + (r.stars || 0), 0);
      const metrics: TeamMetrics = {
        totalRepositories: repos.length,
        totalStars,
        battlesWon,
        badgeCount: badges,
      };
      return userIds.map(() => ({ ...metrics }));
    }

    const [repos, battleRows, badgeRows] = await Promise.all([
      repoDelegate.findMany({
        where: { userId: { in: uniqueIds } },
        select: { userId: true, stars: true },
      }),
      typeof battleDelegate.findMany === 'function'
        ? battleDelegate.findMany({
            where: { winnerId: { in: uniqueIds } },
            select: { winnerId: true },
          })
        : Promise.all(
            uniqueIds.map(async (id) => ({
              id,
              count: await battleDelegate.count({ where: { winnerId: id } }),
            })),
          ),
      typeof badgeDelegate.findMany === 'function'
        ? badgeDelegate.findMany({
            where: { userId: { in: uniqueIds } },
            select: { userId: true },
          })
        : Promise.all(
            uniqueIds.map(async (id) => ({
              id,
              count: await badgeDelegate.count({ where: { userId: id } }),
            })),
          ),
    ]);

    const repoMap = new Map<string, { count: number; stars: number }>();
    for (const r of repos) {
      if (!r.userId) continue;
      const entry = repoMap.get(r.userId) ?? { count: 0, stars: 0 };
      entry.count += 1;
      entry.stars += r.stars || 0;
      repoMap.set(r.userId, entry);
    }

    const battleMap = new Map<string, number>();
    for (const row of battleRows) {
      if ('count' in row && typeof row.count === 'number') {
        battleMap.set(row.id, row.count);
      } else if ('winnerId' in row && row.winnerId) {
        battleMap.set(row.winnerId, (battleMap.get(row.winnerId) ?? 0) + 1);
      }
    }

    const badgeMap = new Map<string, number>();
    for (const row of badgeRows) {
      if ('count' in row && typeof row.count === 'number') {
        badgeMap.set(row.id, row.count);
      } else if ('userId' in row && row.userId) {
        badgeMap.set(row.userId, (badgeMap.get(row.userId) ?? 0) + 1);
      }
    }

    return userIds.map((uid) => {
      const repoEntry = repoMap.get(uid);
      return {
        totalRepositories: repoEntry?.count ?? 0,
        totalStars: repoEntry?.stars ?? 0,
        battlesWon: battleMap.get(uid) ?? 0,
        badgeCount: badgeMap.get(uid) ?? 0,
      };
    });
  }
}
