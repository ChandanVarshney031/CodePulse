import { describe, expect, it } from 'vitest';
import { computeInstitutionLeaderboard } from './institution-leaderboard';

describe('institution-leaderboard (#8415)', () => {
  it('aggregates opt-in affiliations, excludes unverified/below-threshold institutions, and paginates', () => {
    const res = computeInstitutionLeaderboard(
      [
        { userId: '1', institutionId: 'mit', institutionName: 'MIT', xp: 1000 },
        { userId: '2', institutionId: 'mit', institutionName: 'MIT', xp: 2000 },
        { userId: '3', institutionId: 'mit', institutionName: 'MIT', xp: 3000 },
        { userId: '4', institutionId: 'small-uni', institutionName: 'Small Uni', xp: 9999 },
        { userId: '5', institutionId: null, institutionName: null, xp: 5000 },
      ],
      { minMembers: 3, sortBy: 'averageXp', page: 1, pageSize: 10 },
    );

    expect(res.total).toBe(1);
    expect(res.items[0]).toEqual({
      institutionId: 'mit',
      institutionName: 'MIT',
      memberCount: 3,
      totalXp: 6000,
      averageXp: 2000,
    });
  });
});
