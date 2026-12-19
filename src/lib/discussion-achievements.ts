import type { Achievement, DeveloperStats } from "@/types";

export const DISCUSSION_ACHIEVEMENT_ID = "community-problem-solver";
export const DISCUSSION_ACHIEVEMENT_TARGET = 5;

/**
 * Merges accepted GitHub Discussion answers into achievement progress counters.
 * Updates existing discussion achievements or surfaces a progress milestone once
 * the developer has accepted answers recorded.
 */
export function mergeDiscussionAchievements(
  achievements: Achievement[],
  stats?: Pick<DeveloperStats, "discussions"> | null,
): Achievement[] {
  const acceptedAnswers = Math.max(0, stats?.discussions?.acceptedAnswers ?? 0);
  let matchedExisting = false;

  const updated = achievements.map((ach) => {
    if (
      ach.id === DISCUSSION_ACHIEVEMENT_ID ||
      ach.category.toLowerCase() === "discussions" ||
      ach.title.toLowerCase().includes("discussion")
    ) {
      matchedExisting = true;
      const target = Math.max(1, ach.target || DISCUSSION_ACHIEVEMENT_TARGET);
      const nextProgress = Math.max(ach.progress ?? 0, acceptedAnswers);
      return {
        ...ach,
        progress: Math.min(nextProgress, target),
        isUnlocked: ach.isUnlocked || nextProgress >= target,
      };
    }
    return ach;
  });

  if (!matchedExisting && acceptedAnswers > 0) {
    updated.push({
      id: DISCUSSION_ACHIEVEMENT_ID,
      title: "Discussion Problem Solver",
      description: `Have ${DISCUSSION_ACHIEVEMENT_TARGET} answers marked as accepted in GitHub Discussions.`,
      icon: "Award",
      category: "Social",
      rarity: "rare",
      isUnlocked: acceptedAnswers >= DISCUSSION_ACHIEVEMENT_TARGET,
      progress: Math.min(acceptedAnswers, DISCUSSION_ACHIEVEMENT_TARGET),
      target: DISCUSSION_ACHIEVEMENT_TARGET,
      xpReward: 250,
    });
  }

  return updated;
}
