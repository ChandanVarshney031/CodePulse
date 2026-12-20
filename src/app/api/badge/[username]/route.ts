import {
  type DeveloperBadgeData,
  generateBadgeSvg,
  generateFallbackSvg,
} from "@/lib/badge/badge-svg";
import {
  getContributionsApiBaseUrl,
  getGithubApiBaseUrl,
} from "@/app/api/github/developer/cache-policy";

const BADGE_CACHE_TTL_MS = 5 * 60 * 1000;
const BADGE_CACHE_MAX_ENTRIES = 500;

interface BadgeCacheEntry {
  data: DeveloperBadgeData;
  expiresAt: number;
}

const badgeDataCache = new Map<string, BadgeCacheEntry>();

export function resetBadgeCacheForTests(): void {
  badgeDataCache.clear();
}

function getCachedBadgeData(username: string): DeveloperBadgeData | null {
  const key = username.toLowerCase();
  const entry = badgeDataCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    badgeDataCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedBadgeData(username: string, data: DeveloperBadgeData): void {
  const key = username.toLowerCase();
  if (badgeDataCache.size >= BADGE_CACHE_MAX_ENTRIES && !badgeDataCache.has(key)) {
    const oldestKey = badgeDataCache.keys().next().value;
    if (oldestKey) badgeDataCache.delete(oldestKey);
  }
  badgeDataCache.set(key, {
    data,
    expiresAt: Date.now() + BADGE_CACHE_TTL_MS,
  });
}

interface GitHubBadgeUser {
  login: string;
  name?: string | null;
  followers?: number;
}

interface GitHubBadgeRepo {
  stargazers_count?: number;
}

interface GitHubSearchCount {
  total_count?: number;
}

interface BadgeContributionDay {
  date: string;
  contributionCount: number;
}

interface BadgeFetchResult {
  data: DeveloperBadgeData | null;
  warnings: string[];
}

function recordBadgeFetchWarning(
  warnings: string[],
  metric: string,
  err: unknown
): void {
  const detail = err instanceof Error ? err.message : String(err);
  console.warn(`[badge] Failed to fetch ${metric}:`, detail);
  warnings.push(metric);
}

// ==========================================
// Data Fetcher
// ==========================================

async function fetchDeveloperData(username: string): Promise<BadgeFetchResult> {
  const warnings: string[] = [];
  const githubToken = process.env.GITHUB_TOKEN || "";
  const backendBase = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL;

  // 1. Try fetching from NestJS backend if available
  if (backendBase) {
    try {
      const backendUrl = `${backendBase.replace(/\/$/, "")}/github/developer?username=${encodeURIComponent(username)}`;
      const res = await fetch(backendUrl, {
        headers: githubToken ? { Authorization: `Bearer ${githubToken}` } : {},
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const payload = await res.json();
        const data = payload && payload.data ? payload.data : payload;
        if (data && data.username) {
          const score = typeof data.score === "number" ? data.score : 50;
          let tier: DeveloperBadgeData["tier"] = "GOLD";
          if (score >= 90) tier = "LEGENDARY";
          else if (score >= 75) tier = "DIAMOND";
          else if (score >= 50) tier = "GOLD";
          else if (score >= 25) tier = "SILVER";
          else tier = "BRONZE";

          return {
            data: {
              username: data.username,
              name: data.name || data.username,
              score,
              rankTitle: data.globalRank?.title || "Top Contributor",
              personaTitle: data.persona?.title || "Active Developer",
              tier,
              totalCommits: data.stats?.totalCommits || 0,
              totalStars: data.stats?.totalStars || 0,
              totalPRs: data.stats?.totalPRs || 0,
              streak: data.stats?.streak || 0,
            },
            warnings,
          };
        }
      }
    } catch (err) {
      recordBadgeFetchWarning(warnings, "backend", err);
    }
  }

  // 2. Fetch directly from GitHub API (or configured mock upstream)
  try {
    const githubApiBase = getGithubApiBaseUrl();
    const contributionsApiBase = getContributionsApiBaseUrl();
    const fetchOptions: RequestInit = {
      headers: {
        Accept: "application/vnd.github.v3+json",
        ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
      },
      next: { revalidate: 3600 },
    };

    const userRes = await fetch(
      `${githubApiBase}/users/${encodeURIComponent(username)}`,
      fetchOptions
    );

    if (!userRes.ok) {
      return { data: null, warnings };
    }

    const userData = (await userRes.json()) as GitHubBadgeUser;

    // Fetch repositories for total stars and repo metrics
    let totalStars = 0;
    try {
      const reposRes = await fetch(
        `${githubApiBase}/users/${encodeURIComponent(username)}/repos?per_page=100`,
        fetchOptions
      );
      if (reposRes.ok) {
        const repos = (await reposRes.json()) as unknown;
        if (Array.isArray(repos)) {
          totalStars = (repos as GitHubBadgeRepo[]).reduce(
            (acc, r) => acc + (r.stargazers_count || 0),
            0
          );
        }
      } else {
        warnings.push(`repos:${reposRes.status}`);
      }
    } catch (err) {
      recordBadgeFetchWarning(warnings, "repos", err);
    }

    // Fetch PR count
    let totalPRs = 0;
    try {
      const prsRes = await fetch(
        `${githubApiBase}/search/issues?q=type:pr+author:${encodeURIComponent(username)}`,
        fetchOptions
      );
      if (prsRes.ok) {
        const prsData = (await prsRes.json()) as GitHubSearchCount;
        totalPRs = prsData.total_count || 0;
      } else {
        warnings.push(`prs:${prsRes.status}`);
      }
    } catch (err) {
      recordBadgeFetchWarning(warnings, "prs", err);
    }

    // Fetch commits count
    let totalCommits = 0;
    try {
      const commitsRes = await fetch(
        `${githubApiBase}/search/commits?q=author:${encodeURIComponent(username)}`,
        {
          ...fetchOptions,
          headers: {
            Accept: "application/vnd.github.cloak-preview",
            ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
          },
        }
      );
      if (commitsRes.ok) {
        const commitsData = (await commitsRes.json()) as GitHubSearchCount;
        totalCommits = commitsData.total_count || 0;
      } else {
        warnings.push(`commits:${commitsRes.status}`);
      }
    } catch (err) {
      recordBadgeFetchWarning(warnings, "commits", err);
    }

    // Fetch streak estimate
    let streak = 0;
    try {
      const streakRes = await fetch(
        `${contributionsApiBase}/${encodeURIComponent(username)}.json`,
        { signal: AbortSignal.timeout(3000) }
      );
      if (streakRes.ok) {
        const streakData = (await streakRes.json()) as {
          contributions?: BadgeContributionDay[][];
        };
        const days = (streakData.contributions || []).flat();
        let currentStreak = 0;
        const today = new Date().toISOString().split("T")[0];
        let todayIdx = days.findIndex((d) => d.date === today);
        if (todayIdx === -1) todayIdx = days.length - 1;

        if (todayIdx >= 0 && days[todayIdx]?.contributionCount === 0) todayIdx--;

        if (todayIdx >= 0 && days[todayIdx]?.contributionCount > 0) {
          for (let i = todayIdx; i >= 0; i--) {
            if (days[i].contributionCount > 0) currentStreak++;
            else break;
          }
        }
        streak = currentStreak;
      } else {
        warnings.push(`streak:${streakRes.status}`);
      }
    } catch (err) {
      recordBadgeFetchWarning(warnings, "streak", err);
    }

    // Compute developer pulse score & persona
    const score = Math.min(
      100,
      Math.round(
        totalCommits * 0.01 +
          totalPRs * 0.5 +
          totalStars * 1 +
          (userData.followers || 0) * 0.5
      )
    );

    let personaTitle = "Weekend Warrior";
    if (score > 80) personaTitle = "Open Source Hero";
    else if (score > 50) personaTitle = "Consistent Coder";
    else if (score > 25) personaTitle = "Rising Contributor";

    let rankTitle = "Top 50% Worldwide";
    let tier: DeveloperBadgeData["tier"] = "BRONZE";

    if (score >= 90) {
      rankTitle = "Top 0.1% Worldwide";
      tier = "LEGENDARY";
    } else if (score >= 75) {
      rankTitle = "Top 1% Worldwide";
      tier = "DIAMOND";
    } else if (score >= 60) {
      rankTitle = "Top 5% Worldwide";
      tier = "GOLD";
    } else if (score >= 40) {
      rankTitle = "Top 15% Worldwide";
      tier = "SILVER";
    }

    return {
      data: {
        username: userData.login,
        name: userData.name || userData.login,
        score,
        rankTitle,
        personaTitle,
        tier,
        totalCommits,
        totalStars,
        totalPRs,
        streak,
      },
      warnings,
    };
  } catch (error) {
    console.error("Error fetching developer badge stats:", error);
    return { data: null, warnings };
  }
}

// ==========================================
// Route Handler
// ==========================================

export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> }
) {
  const { username } = await params;
  const decodedUsername = decodeURIComponent(username || "").trim();

  // If username is empty or invalid, return fallback badge
  if (!decodedUsername) {
    const fallbackSvg = generateFallbackSvg("unknown");
    return new Response(fallbackSvg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=600",
        "Vary": "Accept-Encoding",
      },
    });
  }

  const { searchParams } = new URL(request.url);
  const theme = searchParams.get("theme") || "dark";

  const cachedData = getCachedBadgeData(decodedUsername);
  if (cachedData) {
    const svgBadge = generateBadgeSvg(cachedData, theme);
    return new Response(svgBadge, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600, s-maxage=7200",
        "Vary": "Accept-Encoding",
        "X-Badge-Cache": "HIT",
      },
    });
  }

  const { data: devData, warnings } = await fetchDeveloperData(decodedUsername);

  // If user is not found, return elegant fallback SVG badge
  if (!devData) {
    const fallbackSvg = generateFallbackSvg(decodedUsername);
    return new Response(svgBadgeOrFallback(fallbackSvg), {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=600",
        "Vary": "Accept-Encoding",
        "X-Badge-Cache": "MISS",
        ...(warnings.length > 0 ? { "X-Badge-Warnings": warnings.join(",") } : {}),
      },
    });
  }

  if (warnings.length === 0) {
    setCachedBadgeData(decodedUsername, devData);
  }

  // Generate dynamic SVG badge
  const svgBadge = generateBadgeSvg(devData, theme);

  return new Response(svgBadge, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control":
        warnings.length > 0
          ? "public, max-age=300, s-maxage=600"
          : "public, max-age=3600, s-maxage=7200",
      "Vary": "Accept-Encoding",
      "X-Badge-Cache": "MISS",
      ...(warnings.length > 0 ? { "X-Badge-Warnings": warnings.join(",") } : {}),
    },
  });
}

function svgBadgeOrFallback(svg: string): string {
  return svg;
}
