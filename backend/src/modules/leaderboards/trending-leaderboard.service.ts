import { Injectable, Inject, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { PrismaService } from '../../prisma/prisma.service';
import { isTrendingOptedOut } from '../settings/settings.service';

export const DEFAULT_MIN_WEEKLY_ACTIVITY_COUNT = 3;
export const DEFAULT_MIN_WEEKLY_XP_GAIN = 50;
export const TRENDING_CACHE_PREFIX = 'leaderboard:trending';
export const TRENDING_SNAPSHOT_CACHE_KEY = 'leaderboard:trending:snapshot';
export const TRENDING_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (refreshed weekly by cron)

export interface TrendingUserMetricsInput {
  id: string;
  username: string;
  name?: string | null;
  avatarUrl?: string | null;
  country?: string | null;
  primaryLanguage?: string | null;
  publicRepos?: number;
  totalStars?: number;
  followers?: number;
  currentXp: number;
  weeklyXpGain: number;
  currentRank?: number | null;
  previousRank?: number | null;
  activityCount: number;
  optedOut?: boolean;
}

export interface TrendingLeaderboardEntry {
  id: string;
  username: string;
  name: string;
  avatarUrl: string | null;
  country: string | null;
  primaryLanguage: string | null;
  publicRepos: number;
  totalStars: number;
  followers: number;
  rank: number;
  previousRank: number;
  globalRank: number;
  rankChange: number;
  weeklyXpGain: number;
  currentXp: number;
  score: number;
  activityCount: number;
}

export interface ComputeTrendingOptions {
  minActivityCount?: number;
  minWeeklyXpGain?: number;
}

export function getIsoWeekKey(date: Date = new Date()): string {
  const utc = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Pure weekly trending calculation:
 * - Excludes opted-out users and users below the minimum weekly activity/XP thresholds.
 * - Computes weekly XP gain and rank change (positive = climbed up the standings).
 * - Orders deterministically by weekly XP gain desc, then rank change desc, then activityCount desc.
 */
export function computeWeeklyTrending(
  users: readonly TrendingUserMetricsInput[],
  options: ComputeTrendingOptions = {},
): TrendingLeaderboardEntry[] {
  const minActivityCount =
    options.minActivityCount ?? DEFAULT_MIN_WEEKLY_ACTIVITY_COUNT;
  const minWeeklyXpGain =
    options.minWeeklyXpGain ?? DEFAULT_MIN_WEEKLY_XP_GAIN;

  if (!Array.isArray(users) || users.length === 0) {
    return [];
  }

  // Derive consistent before/after ranks across all active users when explicit snapshots are absent
  const sortedByCurrent = [...users].sort((a, b) =>
    b.currentXp !== a.currentXp
      ? b.currentXp - a.currentXp
      : a.username.localeCompare(b.username),
  );
  const derivedCurrentRank = new Map<string, number>();
  sortedByCurrent.forEach((u, idx) => derivedCurrentRank.set(u.id, idx + 1));

  const sortedByPrevious = [...users].sort((a, b) => {
    const prevA = Math.max(0, a.currentXp - Math.max(0, a.weeklyXpGain));
    const prevB = Math.max(0, b.currentXp - Math.max(0, b.weeklyXpGain));
    return prevB !== prevA
      ? prevB - prevA
      : a.username.localeCompare(b.username);
  });
  const derivedPreviousRank = new Map<string, number>();
  sortedByPrevious.forEach((u, idx) => derivedPreviousRank.set(u.id, idx + 1));

  const eligible = users.filter(
    (user) =>
      !user.optedOut &&
      user.activityCount >= minActivityCount &&
      user.weeklyXpGain >= minWeeklyXpGain,
  );

  const scored = eligible.map((user) => {
    const globalRank =
      typeof user.currentRank === 'number' && user.currentRank > 0
        ? user.currentRank
        : (derivedCurrentRank.get(user.id) ?? 1);
    const previousRank =
      typeof user.previousRank === 'number' && user.previousRank > 0
        ? user.previousRank
        : (derivedPreviousRank.get(user.id) ?? globalRank);
    const rankChange = previousRank - globalRank;

    return {
      id: user.id,
      username: user.username,
      name: user.name?.trim() || user.username,
      avatarUrl: user.avatarUrl ?? null,
      country: user.country ?? null,
      primaryLanguage: user.primaryLanguage ?? null,
      publicRepos: user.publicRepos ?? 0,
      totalStars: user.totalStars ?? 0,
      followers: user.followers ?? 0,
      rank: 0,
      previousRank,
      globalRank,
      rankChange,
      weeklyXpGain: Math.round(user.weeklyXpGain),
      currentXp: Math.round(user.currentXp),
      score: Math.round(user.weeklyXpGain),
      activityCount: user.activityCount,
    };
  });

  scored.sort((a, b) => {
    if (b.weeklyXpGain !== a.weeklyXpGain) {
      return b.weeklyXpGain - a.weeklyXpGain;
    }
    if (b.rankChange !== a.rankChange) {
      return b.rankChange - a.rankChange;
    }
    if (b.activityCount !== a.activityCount) {
      return b.activityCount - a.activityCount;
    }
    return a.username.localeCompare(b.username);
  });

  return scored.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

@Injectable()
export class TrendingLeaderboardService {
  private readonly logger = new Logger(TrendingLeaderboardService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CACHE_MANAGER) private readonly cacheManager?: Cache,
  ) {}

  private resolveThresholds(): ComputeTrendingOptions {
    const rawMinActivity = Number(process.env.TRENDING_MIN_ACTIVITY_COUNT);
    const rawMinXp = Number(process.env.TRENDING_MIN_WEEKLY_XP_GAIN);
    return {
      minActivityCount:
        Number.isFinite(rawMinActivity) && rawMinActivity >= 0
          ? rawMinActivity
          : DEFAULT_MIN_WEEKLY_ACTIVITY_COUNT,
      minWeeklyXpGain:
        Number.isFinite(rawMinXp) && rawMinXp >= 0
          ? rawMinXp
          : DEFAULT_MIN_WEEKLY_XP_GAIN,
    };
  }

  /**
   * Weekly scheduled refresh (every Monday at 00:00 UTC) so the trending list
   * updates consistently once per week without noisy churn.
   */
  @Cron('0 0 * * 1', {
    name: 'weekly-trending-leaderboard-refresh',
    timeZone: 'UTC',
  })
  async refreshWeeklyTrendingSnapshot(): Promise<{
    weekKey: string;
    count: number;
    updatedAt: string;
  }> {
    this.logger.log('Refreshing weekly trending leaderboard snapshot');
    await this.cacheManager?.del(TRENDING_SNAPSHOT_CACHE_KEY);
    const snapshot = await this.buildAndCacheWeeklySnapshot();
    return {
      weekKey: snapshot.weekKey,
      count: snapshot.entries.length,
      updatedAt: snapshot.updatedAt,
    };
  }

  async getTrendingLeaderboard(cursor?: string, limit = 20) {
    const safeLimit = Math.min(Math.max(1, Math.floor(Number(limit) || 20)), 100);
    let snapshot = await this.cacheManager?.get<{
      entries: TrendingLeaderboardEntry[];
      weekKey: string;
      updatedAt: string;
      minActivityCount: number;
      minWeeklyXpGain: number;
    }>(TRENDING_SNAPSHOT_CACHE_KEY);

    if (!snapshot) {
      snapshot = await this.buildAndCacheWeeklySnapshot();
    }

    const startIndex = cursor
      ? Math.max(
          0,
          snapshot.entries.findIndex((entry) => entry.id === cursor) + 1,
        )
      : 0;
    const pageSlice = snapshot.entries.slice(startIndex, startIndex + safeLimit);
    const hasMore = startIndex + safeLimit < snapshot.entries.length;
    const nextCursor =
      hasMore && pageSlice.length > 0
        ? pageSlice[pageSlice.length - 1].id
        : null;

    return {
      data: pageSlice,
      nextCursor,
      weekKey: snapshot.weekKey,
      updatedAt: snapshot.updatedAt,
      thresholds: {
        minActivityCount: snapshot.minActivityCount,
        minWeeklyXpGain: snapshot.minWeeklyXpGain,
      },
      source: 'weekly_trending_xp',
    };
  }

  private async buildAndCacheWeeklySnapshot() {
    const now = new Date();
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thresholds = this.resolveThresholds();

    const [users, xpGroups, activityGroups] = await Promise.all([
      this.prisma.user.findMany({
        where: { isAnonymized: false, deletedAt: null },
        select: {
          id: true,
          username: true,
          name: true,
          avatar: true,
          location: true,
          settings: true,
          userSettings: true,
          rating: {
            select: { xp: true, rank: true },
          },
          stats: {
            select: { totalStars: true, totalRepos: true, followers: true },
          },
          languages: {
            orderBy: { linesOfCode: 'desc' },
            take: 1,
            select: { name: true },
          },
        },
      }),
      this.prisma.xpTransaction.groupBy({
        by: ['userId'],
        where: { createdAt: { gte: weekStart } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.activity.groupBy({
        by: ['userId'],
        where: { createdAt: { gte: weekStart } },
        _count: { _all: true },
      }),
    ]);

    const xpByUser = new Map<string, { sum: number; count: number }>();
    for (const row of xpGroups) {
      xpByUser.set(row.userId, {
        sum: Math.max(0, Number(row._sum?.amount ?? 0)),
        count: Number(row._count?._all ?? 0),
      });
    }

    const activityByUser = new Map<string, number>();
    for (const row of activityGroups) {
      activityByUser.set(row.userId, Number(row._count?._all ?? 0));
    }

    const inputs: TrendingUserMetricsInput[] = users.map((u) => {
      const xpEntry = xpByUser.get(u.id);
      const activityEvents = activityByUser.get(u.id) ?? 0;
      const activityCount = Math.max(activityEvents, xpEntry?.count ?? 0);

      return {
        id: u.id,
        username: u.username,
        name: u.name,
        avatarUrl: u.avatar,
        country: u.location,
        primaryLanguage: u.languages?.[0]?.name ?? null,
        publicRepos: u.stats?.totalRepos ?? 0,
        totalStars: u.stats?.totalStars ?? 0,
        followers: u.stats?.followers ?? 0,
        currentXp: u.rating?.xp ?? 0,
        weeklyXpGain: xpEntry?.sum ?? 0,
        currentRank: u.rating?.rank ?? null,
        activityCount,
        optedOut: isTrendingOptedOut(u),
      };
    });

    const entries = computeWeeklyTrending(inputs, thresholds);
    const snapshot = {
      entries,
      weekKey: getIsoWeekKey(now),
      updatedAt: now.toISOString(),
      minActivityCount: thresholds.minActivityCount ?? DEFAULT_MIN_WEEKLY_ACTIVITY_COUNT,
      minWeeklyXpGain: thresholds.minWeeklyXpGain ?? DEFAULT_MIN_WEEKLY_XP_GAIN,
    };

    await this.cacheManager?.set(
      TRENDING_SNAPSHOT_CACHE_KEY,
      snapshot,
      TRENDING_CACHE_TTL_MS,
    );
    return snapshot;
  }
}
