import { describe, expect, it } from 'vitest';
import {
  buildMultiDevShareQuery,
  compareDevelopers,
  restoreMultiDevSelection,
} from './multi-dev-comparison';

describe('multi-dev-comparison (#8419)', () => {
  const sampleDevs = [
    { username: 'alice', pulseScore: 88, commits: 420, pullRequests: 35, reviews: 50, streakDays: 21 },
    { username: 'bob', pulseScore: 92, commits: 310, pullRequests: 40, reviews: 30, streakDays: 14 },
    { username: 'carol', pulseScore: 76, commits: 500, pullRequests: 22, reviews: 60, streakDays: 30 },
    { username: 'dave', pulseScore: 92, commits: 280, pullRequests: 18, reviews: 12, streakDays: 7 },
  ];

  it('compares up to four developers and identifies metric leaders including ties', () => {
    const result = compareDevelopers(sampleDevs);
    expect(result.rows.find((r) => r.metric === 'pulseScore')?.leaderUsernames).toEqual([
      'bob',
      'dave',
    ]);
    expect(result.rows.find((r) => r.metric === 'commits')?.leaderUsernames).toEqual(['carol']);
    expect(result.shareQuery).toBe('?users=alice%2Cbob%2Ccarol%2Cdave');
  });

  it('preserves user1/user2 URL compatibility for 2-developer comparisons and restores both formats', () => {
    const twoQuery = buildMultiDevShareQuery(['alice', 'bob']);
    expect(twoQuery).toBe('?user1=alice&user2=bob');
    expect(restoreMultiDevSelection(twoQuery)).toEqual(['alice', 'bob']);
    expect(restoreMultiDevSelection('?users=alice,bob,carol')).toEqual([
      'alice',
      'bob',
      'carol',
    ]);
  });

  it('rejects fewer than 2 or more than 4 developers', () => {
    expect(() => compareDevelopers([sampleDevs[0]])).toThrow(RangeError);
    expect(() =>
      compareDevelopers([
        ...sampleDevs,
        { username: 'eve', pulseScore: 70, commits: 100, pullRequests: 5, reviews: 5, streakDays: 2 },
      ]),
    ).toThrow(RangeError);
  });
});
