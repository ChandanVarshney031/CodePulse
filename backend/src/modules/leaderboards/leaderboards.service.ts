import { Injectable, Inject, Logger, Optional } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { GithubSyncService } from './github-sync.service';
import { MaterializedViewRefreshService, FastRefreshTriggerPayload } from './materialized-view-refresh.service';
import { RedisKeys } from '../../common/redis/redis-keys';

@Injectable()
export class LeaderboardsService {
  private readonly logger = new Logger(LeaderboardsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    @InjectQueue('leaderboard-sync') private readonly syncQueue: Queue,
    private readonly githubSync: GithubSyncService,
    @Optional() private readonly mvRefreshService?: MaterializedViewRefreshService,
  ) {}

  async getGlobalLeaderboard(cursor?: string, limit: number = 20) {
    const safeLimit = Math.min(Math.max(1, Math.floor(Number(limit) || 20)), 100);
    const cacheKey = RedisKeys.leaderboardGlobal(cursor, safeLimit);
    const cachedData = await this.cacheManager.get(cacheKey);

    if (cachedData) {
      return cachedData;
    }

    // 1. Query PostgreSQL Materialized View with instant index scan on rank
    try {
      const rows = await this.queryLeaderboardView({
        cursor,
        limit: safeLimit + 1,
      });

      if (rows && rows.length > 0) {
        let nextCursor = null;
        if (rows.length > safeLimit) {
          const nextItem = rows.pop();
          if (nextItem) nextCursor = nextItem.id || nextItem.username;
        }
        const result = { data: rows, nextCursor, source: 'mv_leaderboard_global' };
        // Aligned with 5-minute pg_cron refresh interval
        await this.cacheManager.set(cacheKey, result, 300000);
        return result;
      }
    } catch (err: any) {
      this.logger.debug(`Materialized view query failed, falling back to base table: ${err.message}`);
    }

    // Fallback: Query githubUser table
    const data = await this.prisma.githubUser.findMany({
      take: safeLimit + 1, // +1 for next cursor
      ...(cursor && {
        cursor: { id: cursor },
        skip: 1,
      }),
      orderBy: { score: 'desc' },
    });

    let nextCursor = null;
    if (data.length > safeLimit) {
      const nextItem = data.pop();
      if (nextItem) nextCursor = nextItem.id;
    }

    const result = { data, nextCursor, source: 'github_users_table' };
    await this.cacheManager.set(cacheKey, result, 600000); 

    return result;
  }

  async getIndiaLeaderboard(cursor?: string, limit: number = 20) {
    const safeLimit = Math.min(Math.max(1, Math.floor(Number(limit) || 20)), 100);
    const cacheKey = RedisKeys.leaderboardIndia(cursor, safeLimit);
    const cachedData = await this.cacheManager.get(cacheKey);

    if (cachedData) {
      return cachedData;
    }

    // 1. Query PostgreSQL Materialized View with index scan on (country, rank)
    try {
      const rows = await this.queryLeaderboardView({
        country: 'india',
        cursor,
        limit: safeLimit + 1,
      });

      if (rows && rows.length > 0) {
        let nextCursor = null;
        if (rows.length > safeLimit) {
          const nextItem = rows.pop();
          if (nextItem) nextCursor = nextItem.id || nextItem.username;
        }
        const result = { data: rows, nextCursor, source: 'mv_leaderboard_global' };
        await this.cacheManager.set(cacheKey, result, 300000);
        return result;
      }
    } catch (err: any) {
      this.logger.debug(`Materialized view India query failed, falling back to base table: ${err.message}`);
    }

    // Fallback: Query githubUser table
    const data = await this.prisma.githubUser.findMany({
      where: { country: 'India' },
      take: limit + 1,
      ...(cursor && {
        cursor: { id: cursor },
        skip: 1,
      }),
      orderBy: { score: 'desc' },
    });

    let nextCursor = null;
    if (data.length > limit) {
      const nextItem = data.pop();
      if (nextItem) nextCursor = nextItem.id;
    }

    const result = { data, nextCursor, source: 'github_users_table' };
    await this.cacheManager.set(cacheKey, result, 600000);

    return result;
  }

  private async queryLeaderboardView(options: {
    country?: string;
    cursor?: string;
    limit: number;
  }): Promise<Array<Record<string, unknown>>> {
    const { country, cursor, limit } = options;
    const countryFilter = country
      ? Prisma.sql`LOWER(country) = ${country.toLowerCase()}`
      : Prisma.sql`TRUE`;
    const cursorFilter = cursor
      ? Prisma.sql`AND rank > COALESCE((
          SELECT rank FROM mv_leaderboard_global
          WHERE (user_id = ${cursor} OR username = ${cursor})
            AND ${countryFilter}
          LIMIT 1
        ), 0)`
      : Prisma.empty;

    return this.prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
      SELECT
        user_id AS id,
        username,
        name,
        avatar AS "avatarUrl",
        country,
        total_xp AS score,
        battle_wins,
        total_battles,
        win_rate,
        rank
      FROM mv_leaderboard_global
      WHERE ${countryFilter}
        ${cursorFilter}
      ORDER BY rank ASC
      LIMIT ${limit};
    `);
  }

  /**
   * Refreshes mv_leaderboard_global concurrently on PostgreSQL.
   */
  async refreshMaterializedView(triggeredBy: 'manual' | 'event_top10' | 'event_high_stakes' = 'manual') {
    if (this.mvRefreshService) {
      return this.mvRefreshService.executeConcurrentRefresh(triggeredBy);
    }
    await this.prisma.$executeRaw`REFRESH MATERIALIZED VIEW CONCURRENTLY mv_leaderboard_global;`;
    return { success: true };
  }

  /**
   * Evaluates match completion and triggers fast refresh if high stakes or top 10 player.
   */
  async triggerFastRefreshIfTopPlayer(payload: FastRefreshTriggerPayload) {
    if (this.mvRefreshService) {
      return this.mvRefreshService.triggerFastRefreshIfTopPlayer(payload);
    }
    return false;
  }

  async getFriendsLeaderboard(userId: string, cursor?: string, limit: number = 20) {
    // Look up current user's github username
    const currentUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true }
    });

    if (!currentUser) return { data: [], nextCursor: null };

    const username = currentUser.username;
    // 1. Check Redis cache for the final leaderboard data first!
    const cacheKey = RedisKeys.leaderboardFriends(username, cursor, limit);
    const cachedData = await this.cacheManager.get(cacheKey);

    if (cachedData) {
      return cachedData;
    }

    // 2. Fetch Network
    const cacheKeyNetwork = RedisKeys.githubNetwork(username);
    let usernames: string[] = await this.cacheManager.get(cacheKeyNetwork) || [];

    if (!usernames || usernames.length === 0) {
      // Fetch directly from github API
      const [following, followers] = await Promise.all([
        this.githubSync.fetchNetwork(username, undefined, 'following', 50),
        this.githubSync.fetchNetwork(username, undefined, 'followers', 50)
      ]);
      
      usernames = Array.from(new Set([...following, ...followers]));
      // Cache network for 24 hours (86,400,000 ms)
      await this.cacheManager.set(cacheKeyNetwork, usernames, 86400000);
      
      // Dispatch sync jobs for friends so they eventually show up in github_users table
      usernames.forEach(friend => {
        this.syncQueue.add('sync-user', { username: friend });
      });
    }

    if (usernames.length === 0) return { data: [], nextCursor: null };

    const data = await this.prisma.githubUser.findMany({
      where: { username: { in: usernames } },
      take: limit + 1,
      ...(cursor && {
        cursor: { id: cursor },
        skip: 1,
      }),
      orderBy: { score: 'desc' },
    });

    let nextCursor = null;
    if (data.length > limit) {
      const nextItem = data.pop();
      if (nextItem) nextCursor = nextItem.id;
    }

    const result = { data, nextCursor };

    // 4. Cache final result for 24 hours ONLY if we actually got data back
    // (If data is empty, it means BullMQ is still fetching, so we don't cache the empty result for 24 hours!)
    if (data.length > 0) {
      await this.cacheManager.set(cacheKey, result, 86400000);
    }

    return result; 
  }

  /**
   * Called when a user searches for a profile.
   * Checks if user exists and is fresh. If not, dispatches a background job.
   */
  async searchProfile(username: string) {
    const user = await this.prisma.githubUser.findUnique({
      where: { username: username.toLowerCase() } // assuming normalized usernames
    });

    const oneDayAgo = new Date();
    oneDayAgo.setHours(oneDayAgo.getHours() - 24);

    if (!user || user.lastSyncedAt < oneDayAgo) {
      // Trigger background sync
      this.logger.log(`Dispatching background sync for ${username}`);
      await this.syncQueue.add('sync-user', { username });
    }

    return user; 
  }
}
