import { describe, it, expect } from 'vitest';
import {
  allOf,
  anyOf,
  evaluateAchievements,
  minBattlesWon,
  minPrsMerged,
  minStreak,
  type AchievementRule,
} from './rule-evaluator';

describe('evaluateAchievements (#8574)', () => {
  const rules: AchievementRule[] = [
    { id: 'streak-7', name: '7-Day Streak', predicate: minStreak(7) },
    { id: 'pr-hero', name: 'PR Hero', predicate: allOf(minPrsMerged(10), minStreak(3)) },
    { id: 'arena-champ', name: 'Arena Champ', predicate: anyOf(minBattlesWon(5), minPrsMerged(50)) },
  ];

  it('unlocks matching rules across composable predicates', () => {
    const unlocked = evaluateAchievements(rules, {
      streakDays: 7,
      prsMerged: 12,
      battlesWon: 1,
    });
    expect(unlocked).toEqual(['streak-7', 'pr-hero']);
  });

  it('is idempotent and skips already unlocked achievements', () => {
    const unlocked = evaluateAchievements(
      rules,
      { streakDays: 10, prsMerged: 60, battlesWon: 10 },
      new Set(['streak-7', 'pr-hero']),
    );
    expect(unlocked).toEqual(['arena-champ']);
  });
});
