export interface UserContributionProfile {
  username: string;
  topLanguages: string[];
  starredTopics: string[];
  contributedRepos: string[];
}

export interface CandidateRepository {
  fullName: string;
  owner: string;
  primaryLanguage: string;
  topics: string[];
  stars: number;
  isArchived?: boolean;
  daysSinceLastPush: number;
}

export interface RecommendedRepository {
  fullName: string;
  score: number;
  reason: string;
  primaryLanguage: string;
  stars: number;
}

const DEFAULT_STARTER_REPOS: RecommendedRepository[] = [
  {
    fullName: 'firstcontributions/first-contributions',
    score: 50,
    reason: 'Beginner-friendly starter repository for open-source onboarding',
    primaryLanguage: 'Markdown',
    stars: 44000,
  },
  {
    fullName: 'vercel/next.js',
    score: 45,
    reason: 'Active TypeScript ecosystem project with frequent good-first-issue labels',
    primaryLanguage: 'TypeScript',
    stars: 125000,
  },
];

export function recommendRepositories(
  profile: UserContributionProfile,
  candidates: CandidateRepository[],
  maxDaysInactive: number = 90,
  limit: number = 10,
): RecommendedRepository[] {
  const userLangs = new Set(profile.topLanguages.map((l) => l.toLowerCase()));
  const userTopics = new Set(profile.starredTopics.map((t) => t.toLowerCase()));
  const contributed = new Set(profile.contributedRepos.map((r) => r.toLowerCase()));
  const ownerLower = profile.username.toLowerCase();

  const scored: RecommendedRepository[] = [];

  for (const repo of candidates) {
    if (repo.isArchived) continue;
    if (repo.daysSinceLastPush > maxDaysInactive) continue;
    if (repo.owner.toLowerCase() === ownerLower) continue;
    if (contributed.has(repo.fullName.toLowerCase())) continue;

    const matchedLang = userLangs.has(repo.primaryLanguage.toLowerCase());
    const matchedTopics = repo.topics.filter((t) => userTopics.has(t.toLowerCase()));

    if (userLangs.size > 0 && !matchedLang && matchedTopics.length === 0) {
      continue;
    }

    const score =
      (matchedLang ? 40 : 0) +
      matchedTopics.length * 20 +
      Math.min(20, Math.floor(Math.log10(Math.max(10, repo.stars)) * 4));

    const reasons: string[] = [];
    if (matchedLang) reasons.push(`Matches your ${repo.primaryLanguage} experience`);
    if (matchedTopics.length > 0) {
      reasons.push(`Shares topics: ${matchedTopics.slice(0, 2).join(', ')}`);
    }
    if (reasons.length === 0) {
      reasons.push('Active community repository');
    }

    scored.push({
      fullName: repo.fullName,
      score,
      reason: reasons.join(' • '),
      primaryLanguage: repo.primaryLanguage,
      stars: repo.stars,
    });
  }

  if (scored.length === 0 && userLangs.size === 0 && userTopics.size === 0) {
    return DEFAULT_STARTER_REPOS.slice(0, limit);
  }

  return scored.sort((a, b) => b.score - a.score || b.stars - a.stars).slice(0, limit);
}
