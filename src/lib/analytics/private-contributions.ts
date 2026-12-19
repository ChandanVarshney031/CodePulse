export const GITHUB_CONTRIBUTION_SETTINGS_URL =
  "https://github.com/settings/profile";

/**
 * Documented thresholds for detecting a mismatch between a user's GitHub
 * contribution calendar total (which may include private/anonymous contributions)
 * and observed public repository/event data.
 */
export const PRIVATE_CONTRIBUTION_MIN_CALENDAR_TOTAL = 100;
export const PRIVATE_CONTRIBUTION_MIN_GAP = 80;
export const PRIVATE_CONTRIBUTION_RATIO_THRESHOLD = 3;

export interface ContributionMismatchInput {
  username?: string;
  calendarContributions?: number | null;
  publicEventsCount?: number | null;
  stats?: {
    totalCommits?: number | null;
    totalPRs?: number | null;
    totalIssues?: number | null;
  } | null;
}

export interface ContributionMismatchResult {
  username: string;
  hasMismatch: boolean;
  calendarTotal: number;
  publicActivityTotal: number;
  gap: number;
  ratio: number | null;
}

function nonNegativeInt(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}

/**
 * Detects whether a developer's GitHub contribution calendar total substantially
 * exceeds observed public repository and event activity, which commonly occurs
 * when private repository contributions are enabled on the GitHub calendar
 * or hidden from public APIs.
 */
export function detectPrivateContributionMismatch(
  profile: ContributionMismatchInput | null | undefined,
): ContributionMismatchResult {
  const username = profile?.username?.trim() || "";
  const calendarTotal = nonNegativeInt(profile?.calendarContributions);

  const commits = nonNegativeInt(profile?.stats?.totalCommits);
  const prs = nonNegativeInt(profile?.stats?.totalPRs);
  const issues = nonNegativeInt(profile?.stats?.totalIssues);
  const publicEvents = nonNegativeInt(profile?.publicEventsCount);

  const publicActivityTotal = Math.max(commits + prs + issues, publicEvents);
  const gap = Math.max(0, calendarTotal - publicActivityTotal);
  const ratio =
    publicActivityTotal > 0
      ? Number((calendarTotal / publicActivityTotal).toFixed(2))
      : calendarTotal > 0
        ? null
        : 0;

  const hasMismatch =
    Boolean(username) &&
    calendarTotal >= PRIVATE_CONTRIBUTION_MIN_CALENDAR_TOTAL &&
    gap >= PRIVATE_CONTRIBUTION_MIN_GAP &&
    (publicActivityTotal === 0 ||
      calendarTotal >= publicActivityTotal * PRIVATE_CONTRIBUTION_RATIO_THRESHOLD);

  return {
    username,
    hasMismatch,
    calendarTotal,
    publicActivityTotal,
    gap,
    ratio,
  };
}

export function findPrivateContributionMismatches(
  profiles: Array<ContributionMismatchInput | null | undefined>,
): ContributionMismatchResult[] {
  return profiles
    .map((p) => detectPrivateContributionMismatch(p))
    .filter((res) => res.hasMismatch);
}
