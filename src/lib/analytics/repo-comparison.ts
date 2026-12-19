export interface RepositoryComparisonMetrics {
  fullName: string;
  stars: number;
  forks: number;
  recentCommits: number;
  openIssues: number;
  contributors: number;
  languages: string[];
  healthScore: number;
}

export type ComparableMetricKey =
  | 'stars'
  | 'forks'
  | 'recentCommits'
  | 'openIssues'
  | 'contributors'
  | 'healthScore';

export interface MetricComparisonRow {
  metric: ComparableMetricKey;
  leftValue: number;
  rightValue: number;
  winner: 'left' | 'right' | 'tie';
}

export interface RepositoryComparisonResult {
  left: RepositoryComparisonMetrics;
  right: RepositoryComparisonMetrics;
  rows: MetricComparisonRow[];
  shareQuery: string;
}

const REPO_SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function parseRepoSlug(slug: string): { owner: string; name: string } {
  const trimmed = slug.trim();
  if (!REPO_SLUG_RE.test(trimmed)) {
    throw new Error(`Invalid repository identifier "${slug}". Expected "owner/name".`);
  }
  const [owner, name] = trimmed.split('/');
  return { owner, name };
}

export function buildRepoCompareQuery(repo1: string, repo2: string): string {
  const left = parseRepoSlug(repo1);
  const right = parseRepoSlug(repo2);
  const params = new URLSearchParams({
    repo1: `${left.owner}/${left.name}`,
    repo2: `${right.owner}/${right.name}`,
  });
  return `?${params.toString()}`;
}

export function restoreRepoCompareSelection(
  search: string,
): { repo1: string | null; repo2: string | null } {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw1 = params.get('repo1');
  const raw2 = params.get('repo2');
  const repo1 = raw1 && REPO_SLUG_RE.test(raw1.trim()) ? raw1.trim() : null;
  const repo2 = raw2 && REPO_SLUG_RE.test(raw2.trim()) ? raw2.trim() : null;
  return { repo1, repo2 };
}

export function compareRepositories(
  left: RepositoryComparisonMetrics,
  right: RepositoryComparisonMetrics,
): RepositoryComparisonResult {
  parseRepoSlug(left.fullName);
  parseRepoSlug(right.fullName);

  const metrics: ComparableMetricKey[] = [
    'stars',
    'forks',
    'recentCommits',
    'openIssues',
    'contributors',
    'healthScore',
  ];

  const rows: MetricComparisonRow[] = metrics.map((metric) => {
    const leftValue = left[metric];
    const rightValue = right[metric];
    const winner =
      leftValue === rightValue ? 'tie' : leftValue > rightValue ? 'left' : 'right';
    return { metric, leftValue, rightValue, winner };
  });

  return {
    left,
    right,
    rows,
    shareQuery: buildRepoCompareQuery(left.fullName, right.fullName),
  };
}
