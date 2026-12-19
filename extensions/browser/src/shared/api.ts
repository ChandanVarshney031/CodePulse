import {
  type CachedProfileEntry,
  type CodePulseProfileSummary,
  DEFAULT_API_BASE_URL,
} from './types';

const GITHUB_USERNAME_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

/**
 * Top-level GitHub routes that are not user profile pages.
 */
export const GITHUB_RESERVED_PATHS = new Set([
  'about',
  'account',
  'apps',
  'blog',
  'business',
  'codespaces',
  'collections',
  'contact',
  'copilot',
  'customer-stories',
  'dashboard',
  'edu',
  'education',
  'enterprise',
  'events',
  'explore',
  'features',
  'followers',
  'following',
  'gist',
  'gists',
  'git-guides',
  'issues',
  'join',
  'login',
  'logout',
  'marketplace',
  'mobile',
  'new',
  'nonprofit',
  'notifications',
  'open-source',
  'organizations',
  'orgs',
  'password_reset',
  'pricing',
  'pulls',
  'readme',
  'releases',
  'resources',
  'search',
  'security',
  'sessions',
  'settings',
  'shop',
  'signup',
  'site',
  'skills',
  'solutions',
  'sponsors',
  'stars',
  'status',
  'team',
  'topics',
  'trending',
  'users',
  'watching',
  'why-github',
]);

export function sanitizeApiBaseUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || DEFAULT_API_BASE_URL).trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_API_BASE_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_API_BASE_URL;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return DEFAULT_API_BASE_URL;
  }
}

/**
 * Extracts a GitHub username when pathname represents a top-level user profile route
 * (`/<username>`). Returns null on repositories, orgs, settings, or non-profile routes.
 */
export function extractGitHubUsername(pathname: string): string | null {
  const cleanPath = (pathname || '').split('?')[0].split('#')[0].replace(/\/+$/, '');
  if (!cleanPath || cleanPath === '/') return null;

  const segments = cleanPath.split('/').filter(Boolean);
  if (segments.length !== 1) return null;

  const candidate = segments[0];
  if (!GITHUB_USERNAME_REGEX.test(candidate)) return null;
  if (GITHUB_RESERVED_PATHS.has(candidate.toLowerCase())) return null;

  return candidate;
}

export function buildProfileApiUrl(apiBaseUrl: string, username: string): string {
  const base = sanitizeApiBaseUrl(apiBaseUrl);
  const encoded = encodeURIComponent(username);

  if (base.endsWith('/api/v1') || base.endsWith('/api')) {
    return `${base}/users/${encoded}`;
  }
  return `${base}/api/github/developer?username=${encoded}`;
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Normalizes public developer payloads from either `/api/github/developer`
 * or backend `/api/v1/users/:username` into a compact overlay summary.
 * Returns null when the response indicates no public CodePulse profile exists.
 */
export function normalizeCodePulseProfile(
  payload: unknown,
  apiBaseUrl: string = DEFAULT_API_BASE_URL,
): CodePulseProfileSummary | null {
  if (!payload || typeof payload !== 'object') return null;

  const outer = payload as Record<string, unknown>;
  const data =
    !outer.stats &&
    outer.data &&
    typeof outer.data === 'object' &&
    !Array.isArray(outer.data)
      ? (outer.data as Record<string, unknown>)
      : outer;

  if (data.found === false || data.hasProfile === false) {
    return null;
  }

  if (
    typeof data.error === 'string' &&
    data.error.toLowerCase().includes('not found')
  ) {
    return null;
  }

  const username =
    typeof data.username === 'string' && data.username.trim()
      ? data.username.trim()
      : null;
  if (!username) return null;

  const stats =
    data.stats && typeof data.stats === 'object'
      ? (data.stats as Record<string, unknown>)
      : null;
  const rating =
    data.rating && typeof data.rating === 'object'
      ? (data.rating as Record<string, unknown>)
      : null;
  const globalRank =
    data.globalRank && typeof data.globalRank === 'object'
      ? (data.globalRank as Record<string, unknown>)
      : null;
  const persona =
    data.persona && typeof data.persona === 'object'
      ? (data.persona as Record<string, unknown>)
      : null;
  const habit =
    data.habit && typeof data.habit === 'object'
      ? (data.habit as Record<string, unknown>)
      : null;

  // Must carry CodePulse metrics/stats (otherwise treat as missing profile)
  if (!stats && !rating && typeof data.score !== 'number') {
    return null;
  }

  const score = finiteNumber(
    data.score ?? rating?.overallScore ?? rating?.score,
    0,
  );
  const rankTitle =
    typeof globalRank?.title === 'string' && globalRank.title
      ? globalRank.title
      : typeof rating?.tier === 'string' && rating.tier
        ? rating.tier
        : `Score ${score}`;
  const percentile = finiteNumber(
    globalRank?.percentile ?? rating?.percentile,
    100,
  );

  const webBase = sanitizeApiBaseUrl(apiBaseUrl).replace(/\/api(?:\/v1)?$/, '');

  return {
    username,
    name:
      typeof data.name === 'string' && data.name.trim()
        ? data.name.trim()
        : username,
    score,
    rankTitle,
    percentile,
    personaTitle:
      typeof persona?.title === 'string' && persona.title
        ? persona.title
        : typeof rating?.tier === 'string' && rating.tier
          ? rating.tier
          : 'Developer',
    habitTitle:
      typeof habit?.title === 'string' && habit.title
        ? habit.title
        : 'Consistent Coder',
    currentStreak: finiteNumber(
      stats?.streak ?? stats?.currentStreak,
      0,
    ),
    peakStreak: finiteNumber(stats?.peakStreak ?? stats?.longestStreak, 0),
    totalCommits: finiteNumber(stats?.totalCommits, 0),
    totalStars: finiteNumber(stats?.totalStars, 0),
    totalPRs: finiteNumber(stats?.totalPRs, 0),
    profileUrl: `${webBase}/compare?user1=${encodeURIComponent(username)}`,
  };
}

/**
 * Fetches public CodePulse profile telemetry for a GitHub username without sending
 * any cookies, GitHub tokens, or authentication headers.
 */
export async function fetchPublicCodePulseProfile(
  username: string,
  apiBaseUrl: string = DEFAULT_API_BASE_URL,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<CodePulseProfileSummary | null> {
  const safeBase = sanitizeApiBaseUrl(apiBaseUrl);
  const endpoint = buildProfileApiUrl(safeBase, username);

  const response = await fetchImpl(endpoint, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
    },
  });

  if (response.status === 404 || response.status === 204) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`CodePulse API responded with HTTP ${response.status}`);
  }

  const payload = await response.json();
  return normalizeCodePulseProfile(payload, safeBase);
}

export function isCacheEntryFresh(
  entry: CachedProfileEntry | null | undefined,
  apiBaseUrl: string,
  now: number = Date.now(),
): entry is CachedProfileEntry {
  if (!entry) return false;
  return (
    entry.apiBaseUrl === sanitizeApiBaseUrl(apiBaseUrl) &&
    typeof entry.expiresAt === 'number' &&
    entry.expiresAt > now
  );
}

/**
 * Detects GitHub's active light/dark theme so the injected card blends cleanly
 * in both light and dark modes (including `data-color-mode="auto"`).
 */
export function detectGitHubTheme(
  doc: Document,
  matchMediaImpl?: (query: string) => { matches: boolean },
): 'light' | 'dark' {
  const root = doc.documentElement;
  const colorMode = root?.getAttribute('data-color-mode');

  if (colorMode === 'dark') return 'dark';
  if (colorMode === 'light') return 'light';

  if (colorMode === 'auto') {
    const matcher =
      matchMediaImpl ||
      (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia.bind(window)
        : undefined);
    if (matcher) {
      return matcher('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
  }

  const darkTheme = root?.getAttribute('data-dark-theme') || '';
  if (darkTheme && colorMode !== 'light') {
    const matcher =
      matchMediaImpl ||
      (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia.bind(window)
        : undefined);
    if (matcher && matcher('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  }

  return 'light';
}
