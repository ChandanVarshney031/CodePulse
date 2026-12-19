export interface RepoContributionCount {
  repoFullName: string;
  repoOwner: string;
  commits: number;
  pullRequests: number;
  issues: number;
}

export interface ExternalProjectSummary {
  repoFullName: string;
  totalContributions: number;
}

export interface ContributionSplitResult {
  ownTotal: number;
  externalTotal: number;
  overallTotal: number;
  ownPercentage: number;
  externalPercentage: number;
  topExternalProjects: ExternalProjectSummary[];
  emptyExternalState: string | null;
}

export function computeContributionSplit(
  username: string,
  entries: RepoContributionCount[],
  topLimit: number = 5,
): ContributionSplitResult {
  const ownerLower = username.trim().toLowerCase();
  let ownTotal = 0;
  let externalTotal = 0;
  const externalMap = new Map<string, number>();

  for (const entry of entries) {
    const count =
      Math.max(0, entry.commits) +
      Math.max(0, entry.pullRequests) +
      Math.max(0, entry.issues);

    if (entry.repoOwner.trim().toLowerCase() === ownerLower) {
      ownTotal += count;
    } else {
      externalTotal += count;
      externalMap.set(
        entry.repoFullName,
        (externalMap.get(entry.repoFullName) ?? 0) + count,
      );
    }
  }

  const overallTotal = ownTotal + externalTotal;
  const ownPercentage = overallTotal === 0 ? 0 : Math.round((ownTotal / overallTotal) * 100);
  const externalPercentage = overallTotal === 0 ? 0 : 100 - ownPercentage;

  const topExternalProjects = Array.from(externalMap.entries())
    .map(([repoFullName, totalContributions]) => ({ repoFullName, totalContributions }))
    .sort((a, b) => b.totalContributions - a.totalContributions)
    .slice(0, topLimit);

  return {
    ownTotal,
    externalTotal,
    overallTotal,
    ownPercentage,
    externalPercentage,
    topExternalProjects,
    emptyExternalState:
      externalTotal === 0
        ? 'No external repository contributions recorded yet.'
        : null,
  };
}
