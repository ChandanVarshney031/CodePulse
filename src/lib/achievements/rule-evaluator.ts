export interface AchievementMetricsSnapshot {
  streakDays: number;
  prsMerged: number;
  battlesWon: number;
}

export type AchievementRulePredicate = (metrics: AchievementMetricsSnapshot) => boolean;

export interface AchievementRule {
  id: string;
  name: string;
  predicate: AchievementRulePredicate;
}

export const minStreak = (days: number): AchievementRulePredicate => (m) => m.streakDays >= days;
export const minPrsMerged = (count: number): AchievementRulePredicate => (m) => m.prsMerged >= count;
export const minBattlesWon = (count: number): AchievementRulePredicate => (m) => m.battlesWon >= count;
export const allOf = (...predicates: AchievementRulePredicate[]): AchievementRulePredicate => (m) =>
  predicates.every((p) => p(m));
export const anyOf = (...predicates: AchievementRulePredicate[]): AchievementRulePredicate => (m) =>
  predicates.some((p) => p(m));

/**
 * Evaluates achievement rules idempotently, returning only newly unlocked achievement IDs.
 */
export function evaluateAchievements(
  rules: readonly AchievementRule[],
  metrics: AchievementMetricsSnapshot,
  alreadyUnlockedIds: ReadonlySet<string> = new Set(),
): string[] {
  const newlyUnlocked: string[] = [];
  const seen = new Set(alreadyUnlockedIds);

  for (const rule of rules) {
    if (seen.has(rule.id)) continue;
    if (rule.predicate(metrics)) {
      seen.add(rule.id);
      newlyUnlocked.push(rule.id);
    }
  }

  return newlyUnlocked;
}
