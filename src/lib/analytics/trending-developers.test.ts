import { describe, expect, it } from 'vitest';
import { computeTrendingDevelopers } from './trending-developers';

describe('trending-developers (#8418)', () => {
  it('ranks active developers by weekly XP gain and rank delta while excluding opt-outs and low-activity users', () => {
    const result = computeTrendingDevelopers(
      [
        {
          userId: '1',
          username: 'low-activity',
          previousRank: 50,
          currentRank: 10,
          previousXp: 100,
          currentXp: 500,
          weeklyEvents: 2,
        },
        {
          userId: '2',
          username: 'opted-out',
          previousRank: 40,
          currentRank: 5,
          previousXp: 200,
          currentXp: 900,
          weeklyEvents: 20,
          optedOut: true,
        },
        {
          userId: '3',
          username: 'riser-a',
          previousRank: 30,
          currentRank: 12,
          previousXp: 1000,
          currentXp: 1650,
          weeklyEvents: 15,
        },
        {
          userId: '4',
          username: 'riser-b',
          previousRank: 25,
          currentRank: 20,
          previousXp: 1000,
          currentXp: 1300,
          weeklyEvents: 8,
        },
      ],
      { minWeeklyEvents: 5, limit: 10 },
    );

    expect(result.map((r) => r.username)).toEqual(['riser-a', 'riser-b']);
    expect(result[0]).toMatchObject({ xpGain: 650, rankGain: 18 });
  });
});
