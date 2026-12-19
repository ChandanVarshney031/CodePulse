export interface WeeklyDeveloperSnapshot {
  userId: string;
  username: string;
  previousRank: number;
  currentRank: number;
  previousXp: number;
  currentXp: number;
  weeklyEvents: number;
  optedOut?: boolean;
}

export interface TrendingDeveloperEntry {
  userId: string;
  username: string;
  xpGain: number;
  rankGain: number;
  currentRank: number;
  weeklyEvents: number;
}

export interface TrendingOptions {
  minWeeklyEvents?: number;
  limit?: number;
}

export function computeTrendingDevelopers(
  snapshots: WeeklyDeveloperSnapshot[],
  options?: TrendingOptions,
): TrendingDeveloperEntry[] {
  const minWeeklyEvents = options?.minWeeklyEvents ?? 5;
  const limit = options?.limit ?? 20;

  return snapshots
    .filter(
      (dev) =>
        !dev.optedOut &&
        dev.weeklyEvents >= minWeeklyEvents &&
        dev.currentXp > dev.previousXp,
    )
    .map((dev) => ({
      userId: dev.userId,
      username: dev.username,
      xpGain: dev.currentXp - dev.previousXp,
      rankGain: dev.previousRank - dev.currentRank,
      currentRank: dev.currentRank,
      weeklyEvents: dev.weeklyEvents,
    }))
    .sort((a, b) => {
      if (b.xpGain !== a.xpGain) return b.xpGain - a.xpGain;
      if (b.rankGain !== a.rankGain) return b.rankGain - a.rankGain;
      return a.currentRank - b.currentRank;
    })
    .slice(0, limit);
}
