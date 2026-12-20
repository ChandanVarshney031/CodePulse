export type CompetitivePlatform = 'leetcode' | 'codeforces' | 'codechef';

export const COMPETITIVE_PLATFORMS: readonly CompetitivePlatform[] = [
  'leetcode',
  'codeforces',
  'codechef',
] as const;

export const COMPETITIVE_PLATFORM_LABELS: Record<CompetitivePlatform, string> = {
  leetcode: 'LeetCode',
  codeforces: 'Codeforces',
  codechef: 'CodeChef',
};

export const CP_USERNAME_REGEX = /^[a-zA-Z0-9._-]{1,40}$/;
export const DEFAULT_CP_CACHE_TTL_MS = 30 * 60 * 1000;
export const DEFAULT_CP_TIMEOUT_MS = 5000;
const MAX_CP_CACHE_ENTRIES = 500;

export const CP_HANDLES_STORAGE_KEY = 'codepulse_competitive_handles_v1';
export const CP_HANDLES_EVENT = 'codepulse-competitive-handles-changed';

export type CompetitiveHandles = Partial<Record<CompetitivePlatform, string>>;

export interface CompetitiveProfileResult {
  platform: CompetitivePlatform;
  platformLabel: string;
  username: string;
  status: 'ok' | 'not_found' | 'invalid' | 'unavailable';
  rating: number | null;
  solvedCount: number | null;
  profileUrl: string;
  cached: boolean;
  error?: string;
}

interface CachedCpEntry {
  result: CompetitiveProfileResult;
  expiresAt: number;
}

const cpCache = new Map<string, CachedCpEntry>();

export function clearCompetitiveProfileCache(): void {
  cpCache.clear();
}

export function resolveCompetitiveCacheTtlMs(overrideMs?: number): number {
  if (typeof overrideMs === 'number' && Number.isFinite(overrideMs) && overrideMs >= 0) {
    return overrideMs;
  }
  const envMs = Number(process.env.COMPETITIVE_PROFILE_CACHE_TTL_MS);
  if (Number.isFinite(envMs) && envMs >= 0) {
    return envMs;
  }
  const envSec = Number(process.env.COMPETITIVE_PROFILE_CACHE_TTL_SEC);
  if (Number.isFinite(envSec) && envSec >= 0) {
    return envSec * 1000;
  }
  return DEFAULT_CP_CACHE_TTL_MS;
}

export function validateCompetitiveUsername(
  platform: CompetitivePlatform,
  rawUsername: unknown,
): { valid: true; username: string } | { valid: false; error: string } {
  const label = COMPETITIVE_PLATFORM_LABELS[platform];
  if (typeof rawUsername !== 'string' || !rawUsername.trim()) {
    return { valid: false, error: `${label} username is required.` };
  }
  const trimmed = rawUsername.trim();
  if (trimmed.includes('://') || trimmed.includes('@') || /\s/.test(trimmed)) {
    return {
      valid: false,
      error: `Invalid ${label} username: enter a public handle only (no URLs, emails, or spaces).`,
    };
  }
  if (!CP_USERNAME_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: `Invalid ${label} username: must be 1–40 characters using letters, numbers, '.', '_', or '-'.`,
    };
  }
  return { valid: true, username: trimmed };
}

export function readCompetitiveHandles(): CompetitiveHandles {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CP_HANDLES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const out: CompetitiveHandles = {};
    for (const p of COMPETITIVE_PLATFORMS) {
      const val = parsed[p];
      if (typeof val === 'string' && validateCompetitiveUsername(p, val).valid) {
        out[p] = val.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function writeCompetitiveHandles(handles: CompetitiveHandles): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: CompetitiveHandles = {};
    for (const p of COMPETITIVE_PLATFORMS) {
      const val = handles[p];
      if (typeof val === 'string' && val.trim()) {
        clean[p] = val.trim();
      }
    }
    localStorage.setItem(CP_HANDLES_STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new Event(CP_HANDLES_EVENT));
  } catch {
    // Ignore storage unavailability
  }
}

function cacheKeyFor(platform: CompetitivePlatform, username: string): string {
  return `${platform}:${username.toLowerCase()}`;
}

function storeInCache(
  key: string,
  result: CompetitiveProfileResult,
  nowMs: number,
  ttlMs: number,
): void {
  if (ttlMs <= 0) return;
  if (cpCache.has(key)) {
    cpCache.delete(key);
  } else if (cpCache.size >= MAX_CP_CACHE_ENTRIES) {
    const oldest = cpCache.keys().next().value;
    if (oldest !== undefined) cpCache.delete(oldest);
  }
  cpCache.set(key, { result, expiresAt: nowMs + ttlMs });
}

function withTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

async function fetchLeetCode(
  username: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<CompetitiveProfileResult> {
  const profileUrl = `https://leetcode.com/u/${encodeURIComponent(username)}/`;
  const query = `
    query getUserStats($username: String!) {
      matchedUser(username: $username) {
        username
        submitStatsGlobal {
          acSubmissionNum {
            difficulty
            count
          }
        }
      }
      userContestRanking(username: $username) {
        rating
      }
    }
  `;

  const res = await fetchFn('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { username } }),
    signal: withTimeoutSignal(timeoutMs),
  });

  if (res.status === 404) {
    return {
      platform: 'leetcode',
      platformLabel: 'LeetCode',
      username,
      status: 'not_found',
      rating: null,
      solvedCount: null,
      profileUrl,
      cached: false,
      error: `LeetCode user "${username}" was not found.`,
    };
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    data?: {
      matchedUser?: {
        username?: string;
        submitStatsGlobal?: {
          acSubmissionNum?: Array<{ difficulty?: string; count?: number }>;
        };
      } | null;
      userContestRanking?: { rating?: number | null } | null;
    };
  };

  const user = json?.data?.matchedUser;
  if (!user) {
    return {
      platform: 'leetcode',
      platformLabel: 'LeetCode',
      username,
      status: 'not_found',
      rating: null,
      solvedCount: null,
      profileUrl,
      cached: false,
      error: `LeetCode user "${username}" was not found.`,
    };
  }

  const allEntry = user.submitStatsGlobal?.acSubmissionNum?.find(
    (item) => item.difficulty === 'All',
  );
  const solvedCount = typeof allEntry?.count === 'number' ? allEntry.count : 0;
  const rawRating = json?.data?.userContestRanking?.rating;
  const rating =
    typeof rawRating === 'number' && Number.isFinite(rawRating)
      ? Math.round(rawRating)
      : null;

  return {
    platform: 'leetcode',
    platformLabel: 'LeetCode',
    username: user.username || username,
    status: 'ok',
    rating,
    solvedCount,
    profileUrl,
    cached: false,
  };
}

async function fetchCodeforces(
  username: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<CompetitiveProfileResult> {
  const encoded = encodeURIComponent(username);
  const profileUrl = `https://codeforces.com/profile/${encoded}`;

  const [infoRes, statusRes] = await Promise.all([
    fetchFn(`https://codeforces.com/api/user.info?handles=${encoded}`, {
      headers: { Accept: 'application/json' },
      signal: withTimeoutSignal(timeoutMs),
    }),
    fetchFn(
      `https://codeforces.com/api/user.status?handle=${encoded}&from=1&count=1000`,
      {
        headers: { Accept: 'application/json' },
        signal: withTimeoutSignal(timeoutMs),
      },
    ),
  ]);

  if (infoRes.status === 400 || infoRes.status === 404) {
    return {
      platform: 'codeforces',
      platformLabel: 'Codeforces',
      username,
      status: 'not_found',
      rating: null,
      solvedCount: null,
      profileUrl,
      cached: false,
      error: `Codeforces user "${username}" was not found.`,
    };
  }
  if (!infoRes.ok) {
    throw new Error(`HTTP ${infoRes.status}`);
  }

  const infoJson = (await infoRes.json()) as {
    status?: string;
    result?: Array<{ handle?: string; rating?: number; maxRating?: number }>;
  };

  if (infoJson.status !== 'OK' || !infoJson.result?.[0]) {
    return {
      platform: 'codeforces',
      platformLabel: 'Codeforces',
      username,
      status: 'not_found',
      rating: null,
      solvedCount: null,
      profileUrl,
      cached: false,
      error: `Codeforces user "${username}" was not found.`,
    };
  }

  const user = infoJson.result[0];
  let solvedCount: number | null = null;
  if (statusRes.ok) {
    const statusJson = (await statusRes.json()) as {
      status?: string;
      result?: Array<{
        verdict?: string;
        problem?: { contestId?: number; index?: string; name?: string };
      }>;
    };
    if (statusJson.status === 'OK' && Array.isArray(statusJson.result)) {
      const solvedKeys = new Set<string>();
      for (const sub of statusJson.result) {
        if (sub.verdict === 'OK' && sub.problem) {
          solvedKeys.add(
            `${sub.problem.contestId ?? 'g'}:${sub.problem.index ?? sub.problem.name ?? ''}`,
          );
        }
      }
      solvedCount = solvedKeys.size;
    }
  }

  const rating =
    typeof user.rating === 'number' && Number.isFinite(user.rating)
      ? Math.round(user.rating)
      : null;

  return {
    platform: 'codeforces',
    platformLabel: 'Codeforces',
    username: user.handle || username,
    status: 'ok',
    rating,
    solvedCount,
    profileUrl,
    cached: false,
  };
}

async function fetchCodeChef(
  username: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<CompetitiveProfileResult> {
  const encoded = encodeURIComponent(username);
  const profileUrl = `https://www.codechef.com/users/${encoded}`;

  const res = await fetchFn(profileUrl, {
    headers: { Accept: 'text/html,application/json' },
    signal: withTimeoutSignal(timeoutMs),
  });

  if (res.status === 404) {
    return {
      platform: 'codechef',
      platformLabel: 'CodeChef',
      username,
      status: 'not_found',
      rating: null,
      solvedCount: null,
      profileUrl,
      cached: false,
      error: `CodeChef user "${username}" was not found.`,
    };
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = (await res.json()) as {
      currentRating?: number;
      rating?: number;
      solved?: number;
      fullySolved?: number;
      status?: string;
    };
    if (json.status === 'FAILED') {
      return {
        platform: 'codechef',
        platformLabel: 'CodeChef',
        username,
        status: 'not_found',
        rating: null,
        solvedCount: null,
        profileUrl,
        cached: false,
        error: `CodeChef user "${username}" was not found.`,
      };
    }
    const ratingVal = json.currentRating ?? json.rating;
    const solvedVal = json.fullySolved ?? json.solved;
    return {
      platform: 'codechef',
      platformLabel: 'CodeChef',
      username,
      status: 'ok',
      rating: typeof ratingVal === 'number' ? Math.round(ratingVal) : null,
      solvedCount: typeof solvedVal === 'number' ? Math.floor(solvedVal) : null,
      profileUrl,
      cached: false,
    };
  }

  const html = await res.text();
  if (
    /Could not find page/i.test(html) ||
    !/rating-number|Total Problems Solved|Fully Solved/i.test(html)
  ) {
    return {
      platform: 'codechef',
      platformLabel: 'CodeChef',
      username,
      status: 'not_found',
      rating: null,
      solvedCount: null,
      profileUrl,
      cached: false,
      error: `CodeChef user "${username}" was not found.`,
    };
  }

  const ratingMatch = html.match(/class=["'][^"']*rating-number[^"']*["'][^>]*>\s*(\d+)/i);
  const solvedMatch =
    html.match(/Total Problems Solved:\s*(\d+)/i) ??
    html.match(/Fully Solved\s*\((\d+)\)/i);

  return {
    platform: 'codechef',
    platformLabel: 'CodeChef',
    username,
    status: 'ok',
    rating: ratingMatch ? Number.parseInt(ratingMatch[1], 10) : null,
    solvedCount: solvedMatch ? Number.parseInt(solvedMatch[1], 10) : null,
    profileUrl,
    cached: false,
  };
}

/**
 * Fetches a developer's public competitive programming stats with strict validation,
 * bounded timeout, and configurable TTL caching. Never throws on upstream failure.
 */
export async function fetchCompetitiveProfile(
  platform: CompetitivePlatform,
  rawUsername: string,
  options: {
    fetchFn?: typeof fetch;
    ttlMs?: number;
    timeoutMs?: number;
    now?: () => number;
  } = {},
): Promise<CompetitiveProfileResult> {
  const label = COMPETITIVE_PLATFORM_LABELS[platform];
  const validation = validateCompetitiveUsername(platform, rawUsername);
  if (!validation.valid) {
    return {
      platform,
      platformLabel: label,
      username: typeof rawUsername === 'string' ? rawUsername.trim() : '',
      status: 'invalid',
      rating: null,
      solvedCount: null,
      profileUrl: '',
      cached: false,
      error: validation.error,
    };
  }

  const username = validation.username;
  const key = cacheKeyFor(platform, username);
  const nowFn = options.now ?? Date.now;
  const currentNow = nowFn();
  const ttlMs = resolveCompetitiveCacheTtlMs(options.ttlMs);
  const timeoutMs = options.timeoutMs ?? DEFAULT_CP_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? fetch;

  const cached = cpCache.get(key);
  if (cached && currentNow < cached.expiresAt) {
    return { ...cached.result, cached: true };
  }

  try {
    let fetched: CompetitiveProfileResult;
    if (platform === 'leetcode') {
      fetched = await fetchLeetCode(username, fetchFn, timeoutMs);
    } else if (platform === 'codeforces') {
      fetched = await fetchCodeforces(username, fetchFn, timeoutMs);
    } else {
      fetched = await fetchCodeChef(username, fetchFn, timeoutMs);
    }

    if (fetched.status === 'ok' || fetched.status === 'not_found') {
      storeInCache(key, fetched, currentNow, ttlMs);
    }
    return fetched;
  } catch {
    return {
      platform,
      platformLabel: label,
      username,
      status: 'unavailable',
      rating: null,
      solvedCount: null,
      profileUrl:
        platform === 'leetcode'
          ? `https://leetcode.com/u/${encodeURIComponent(username)}/`
          : platform === 'codeforces'
            ? `https://codeforces.com/profile/${encodeURIComponent(username)}`
            : `https://www.codechef.com/users/${encodeURIComponent(username)}`,
      cached: false,
      error: `${label} stats are temporarily unavailable.`,
    };
  }
}
