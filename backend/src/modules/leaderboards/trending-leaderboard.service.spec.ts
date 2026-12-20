import {
  computeWeeklyTrending,
  getIsoWeekKey,
  TRENDING_SNAPSHOT_CACHE_KEY,
  TrendingLeaderboardService,
  type TrendingUserMetricsInput,
} from './trending-leaderboard.service';
import { isTrendingOptedOut } from '../settings/settings.service';

describe('TrendingLeaderboardService & computeWeeklyTrending (#8418)', () => {
  it('computes weekly XP gain and rank change, ordering by biggest weekly gainers', () => {
    const users: TrendingUserMetricsInput[] = [
      {
        id: 'u1',
        username: 'veteran',
        name: 'Veteran Dev',
        currentXp: 10_000,
        weeklyXpGain: 120,
        activityCount: 6,
        optedOut: false,
      },
      {
        id: 'u2',
        username: 'newcomer',
        name: 'Rising Newcomer',
        currentXp: 1_500,
        weeklyXpGain: 1_100, // jumped from 400 XP (bottom) past established dev at 900 XP
        activityCount: 14,
        optedOut: false,
      },
      {
        id: 'u3',
        username: 'steady',
        name: 'Steady Builder',
        currentXp: 1_200,
        weeklyXpGain: 300, // was 900 XP (above newcomer), dropped below newcomer
        activityCount: 8,
        optedOut: false,
      },
    ];

    const trending = computeWeeklyTrending(users, {
      minActivityCount: 3,
      minWeeklyXpGain: 50,
    });

    expect(trending.map((e) => e.username)).toEqual([
      'newcomer',
      'steady',
      'veteran',
    ]);

    // Newcomer climbed from previous rank 3 -> current global rank 2 (rankChange = +1)
    expect(trending[0]).toMatchObject({
      rank: 1,
      weeklyXpGain: 1100,
      previousRank: 3,
      globalRank: 2,
      rankChange: 1,
    });

    // Veteran stayed rank 1 -> 1 (rankChange = 0)
    expect(trending[2]).toMatchObject({
      rank: 3,
      weeklyXpGain: 120,
      rankChange: 0,
    });
  });

  it('uses explicit snapshot currentRank and previousRank when provided', () => {
    const trending = computeWeeklyTrending(
      [
        {
          id: 'u1',
          username: 'climber',
          currentXp: 2500,
          weeklyXpGain: 900,
          currentRank: 18,
          previousRank: 45,
          activityCount: 10,
        },
      ],
      { minActivityCount: 3, minWeeklyXpGain: 50 },
    );

    expect(trending[0].rankChange).toBe(27);
    expect(trending[0].previousRank).toBe(45);
    expect(trending[0].globalRank).toBe(18);
  });

  it('excludes users below activity threshold or weekly XP threshold', () => {
    const users: TrendingUserMetricsInput[] = [
      {
        id: 'u-low-activity',
        username: 'noisy',
        currentXp: 1000,
        weeklyXpGain: 400,
        activityCount: 2, // below minActivityCount (3)
      },
      {
        id: 'u-low-xp',
        username: 'tiny-xp',
        currentXp: 1000,
        weeklyXpGain: 25, // below minWeeklyXpGain (50)
        activityCount: 10,
      },
      {
        id: 'u-eligible',
        username: 'active-dev',
        currentXp: 1200,
        weeklyXpGain: 350,
        activityCount: 5,
      },
    ];

    const trending = computeWeeklyTrending(users, {
      minActivityCount: 3,
      minWeeklyXpGain: 50,
    });

    expect(trending).toHaveLength(1);
    expect(trending[0].username).toBe('active-dev');
  });

  it('excludes users who opted out via trendingOptOut or private privacy setting', () => {
    expect(isTrendingOptedOut({ settings: { trendingOptOut: true } })).toBe(true);
    expect(isTrendingOptedOut({ userSettings: { trendingOptOut: true } })).toBe(true);
    expect(isTrendingOptedOut({ settings: { privacy: 'private' } })).toBe(true);
    expect(isTrendingOptedOut({ settings: { trendingOptOut: false, privacy: 'public' } })).toBe(false);

    const trending = computeWeeklyTrending(
      [
        {
          id: 'u1',
          username: 'opted_out_dev',
          currentXp: 3000,
          weeklyXpGain: 1500,
          activityCount: 12,
          optedOut: isTrendingOptedOut({ userSettings: { trendingOptOut: true } }),
        },
        {
          id: 'u2',
          username: 'visible_dev',
          currentXp: 2000,
          weeklyXpGain: 500,
          activityCount: 6,
          optedOut: isTrendingOptedOut({ settings: { trendingOptOut: false } }),
        },
      ],
      { minActivityCount: 3, minWeeklyXpGain: 50 },
    );

    expect(trending.map((e) => e.username)).toEqual(['visible_dev']);
  });

  describe('Weekly snapshot cache & refresh job', () => {
    let prismaMock: any;
    let cacheMock: any;
    let service: TrendingLeaderboardService;

    beforeEach(() => {
      prismaMock = {
        user: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'u1',
              username: 'alice',
              name: 'Alice',
              avatar: null,
              location: 'India',
              settings: { trendingOptOut: false },
              userSettings: { trendingOptOut: false, privacy: 'public' },
              rating: { xp: 2400, rank: 12 },
              stats: { totalStars: 40, totalRepos: 8, followers: 15 },
              languages: [{ name: 'TypeScript' }],
            },
            {
              id: 'u2',
              username: 'secret_dev',
              name: 'Secret',
              avatar: null,
              location: null,
              settings: { trendingOptOut: true },
              userSettings: null,
              rating: { xp: 5000, rank: 2 },
              stats: { totalStars: 100, totalRepos: 12, followers: 50 },
              languages: [{ name: 'Rust' }],
            },
          ]),
        },
        xpTransaction: {
          groupBy: jest.fn().mockResolvedValue([
            { userId: 'u1', _sum: { amount: 650 }, _count: { _all: 5 } },
            { userId: 'u2', _sum: { amount: 1200 }, _count: { _all: 9 } },
          ]),
        },
        activity: {
          groupBy: jest.fn().mockResolvedValue([
            { userId: 'u1', _count: { _all: 7 } },
            { userId: 'u2', _count: { _all: 11 } },
          ]),
        },
      };

      const cacheStore = new Map<string, unknown>();
      cacheMock = {
        get: jest.fn(async (key: string) => cacheStore.get(key)),
        set: jest.fn(async (key: string, val: unknown) => {
          cacheStore.set(key, val);
        }),
        del: jest.fn(async (key: string) => {
          cacheStore.delete(key);
        }),
      };

      service = new TrendingLeaderboardService(prismaMock, cacheMock);
    });

    it('builds, caches, paginates, and refreshes the weekly trending snapshot', async () => {
      const firstCall = await service.getTrendingLeaderboard(undefined, 20);
      expect(firstCall.data).toHaveLength(1);
      expect(firstCall.data[0].username).toBe('alice');
      expect(firstCall.data[0].weeklyXpGain).toBe(650);
      expect(firstCall.weekKey).toBe(getIsoWeekKey(new Date()));
      expect(cacheMock.set).toHaveBeenCalledWith(
        TRENDING_SNAPSHOT_CACHE_KEY,
        expect.objectContaining({ weekKey: firstCall.weekKey }),
        expect.any(Number),
      );

      // Second call reads cached weekly snapshot without hitting Prisma again
      await service.getTrendingLeaderboard(undefined, 20);
      expect(prismaMock.user.findMany).toHaveBeenCalledTimes(1);

      // Scheduled weekly refresh invalidates cache and recomputes
      const refreshed = await service.refreshWeeklyTrendingSnapshot();
      expect(cacheMock.del).toHaveBeenCalledWith(TRENDING_SNAPSHOT_CACHE_KEY);
      expect(prismaMock.user.findMany).toHaveBeenCalledTimes(2);
      expect(refreshed.count).toBe(1);
    });
  });
});
