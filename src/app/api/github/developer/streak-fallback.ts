import { getGithubApiBaseUrl } from './cache-policy';

export interface StreakDay {
  date: string;
  contributionCount: number;
}

export type StreakSource = "deno" | "graphql" | "none";

export interface StreakCalculationResult {
  currentStreak: number;
  peakStreak: number;
  source: StreakSource;
}

export function computeStreaksFromDays(days: StreakDay[]): {
  currentStreak: number;
  peakStreak: number;
} {
  if (!Array.isArray(days) || days.length === 0) {
    return { currentStreak: 0, peakStreak: 0 };
  }

  let peakStreak = 0;
  let tempStreak = 0;
  for (const day of days) {
    if (day.contributionCount > 0) {
      tempStreak++;
      if (tempStreak > peakStreak) peakStreak = tempStreak;
    } else {
      tempStreak = 0;
    }
  }

  const todayStr = new Date().toISOString().split("T")[0];
  let todayIdx = days.findIndex((d) => d.date === todayStr);
  if (todayIdx === -1) todayIdx = days.length - 1;
  if (todayIdx >= 0 && days[todayIdx].contributionCount === 0) {
    todayIdx--;
  }

  let currentStreak = 0;
  if (todayIdx >= 0 && days[todayIdx].contributionCount > 0) {
    for (let i = todayIdx; i >= 0; i--) {
      if (days[i].contributionCount > 0) currentStreak++;
      else break;
    }
  }

  return { currentStreak, peakStreak };
}

export function computeCalendarTotal(days: StreakDay[]): number {
  if (!Array.isArray(days) || days.length === 0) return 0;
  return days.reduce(
    (sum, day) => sum + (Number.isFinite(day?.contributionCount) && day.contributionCount > 0 ? day.contributionCount : 0),
    0,
  );
}

export async function fetchGraphqlContributionDays(
  username: string,
  token: string | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<StreakDay[] | null> {
  if (!token) return null;

  const query = `query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }`;

  try {
    const res = await fetchFn(`${getGithubApiBaseUrl()}/graphql`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query, variables: { login: username } }),
    });
    if (!res.ok) return null;

    const payload = (await res.json()) as {
      data?: {
        user?: {
          contributionsCollection?: {
            contributionCalendar?: {
              weeks?: Array<{ contributionDays?: StreakDay[] }>;
            };
          };
        };
      };
    };

    const weeks =
      payload?.data?.user?.contributionsCollection?.contributionCalendar?.weeks ??
      [];
    const days = weeks.flatMap((w) => w.contributionDays ?? []);
    if (days.length === 0) return null;

    return days;
  } catch {
    return null;
  }
}

export async function fetchGraphqlStreakFallback(
  username: string,
  token: string | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<{ currentStreak: number; peakStreak: number } | null> {
  const days = await fetchGraphqlContributionDays(username, token, fetchFn);
  if (!days) return null;
  return computeStreaksFromDays(days);
}
