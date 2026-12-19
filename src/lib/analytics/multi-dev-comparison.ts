export interface DeveloperCompareEntry {
  username: string;
  pulseScore: number;
  commits: number;
  pullRequests: number;
  reviews: number;
  streakDays: number;
}

export type DeveloperMetricKey =
  | 'pulseScore'
  | 'commits'
  | 'pullRequests'
  | 'reviews'
  | 'streakDays';

export interface MultiDevMetricRow {
  metric: DeveloperMetricKey;
  values: Record<string, number>;
  leaderUsernames: string[];
}

export interface MultiDevComparison {
  developers: DeveloperCompareEntry[];
  rows: MultiDevMetricRow[];
  shareQuery: string;
}

const USERNAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const MAX_COMPARED_DEVELOPERS = 4;

export function normalizeCompareUsernames(usernames: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const raw of usernames) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!USERNAME_RE.test(trimmed)) {
      throw new Error(`Invalid GitHub username "${raw}"`);
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(trimmed);
    }
    if (normalized.length >= MAX_COMPARED_DEVELOPERS) {
      break;
    }
  }
  return normalized;
}

export function buildMultiDevShareQuery(usernames: string[]): string {
  const list = normalizeCompareUsernames(usernames);
  if (list.length === 2) {
    return `?${new URLSearchParams({ user1: list[0], user2: list[1] }).toString()}`;
  }
  return `?${new URLSearchParams({ users: list.join(',') }).toString()}`;
}

export function restoreMultiDevSelection(search: string): string[] {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const usersParam = params.get('users');
  if (usersParam) {
    return normalizeCompareUsernames(usersParam.split(','));
  }
  const u1 = params.get('user1');
  const u2 = params.get('user2');
  return normalizeCompareUsernames([u1 ?? '', u2 ?? '']);
}

export function compareDevelopers(
  developers: DeveloperCompareEntry[],
): MultiDevComparison {
  if (developers.length < 2 || developers.length > MAX_COMPARED_DEVELOPERS) {
    throw new RangeError('Developer comparison requires between 2 and 4 developers');
  }

  const usernames = normalizeCompareUsernames(developers.map((d) => d.username));
  if (usernames.length !== developers.length) {
    throw new Error('Duplicate usernames are not allowed in comparison');
  }

  const metrics: DeveloperMetricKey[] = [
    'pulseScore',
    'commits',
    'pullRequests',
    'reviews',
    'streakDays',
  ];

  const rows: MultiDevMetricRow[] = metrics.map((metric) => {
    const values: Record<string, number> = {};
    let maxVal = -Infinity;
    for (const dev of developers) {
      const val = dev[metric];
      values[dev.username] = val;
      if (val > maxVal) maxVal = val;
    }
    const leaderUsernames = developers
      .filter((dev) => dev[metric] === maxVal)
      .map((dev) => dev.username);
    return { metric, values, leaderUsernames };
  });

  return {
    developers,
    rows,
    shareQuery: buildMultiDevShareQuery(usernames),
  };
}
