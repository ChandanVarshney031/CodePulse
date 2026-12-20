export const GITHUB_USERNAME_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

export const DEFAULT_NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_NEGATIVE_CACHE_ENTRIES = 2000;

export interface UsernameValidationResult {
  valid: true;
  username: string;
}

export interface UsernameValidationError {
  valid: false;
  status: 400;
  error: string;
}

/**
 * Validates a GitHub username locally before making any upstream calls.
 */
export function validateGithubUsername(
  rawUsername: string | null | undefined,
): UsernameValidationResult | UsernameValidationError {
  if (!rawUsername || !rawUsername.trim()) {
    return {
      valid: false,
      status: 400,
      error: 'Username is required.',
    };
  }

  const username = rawUsername.trim();

  if (username.length > 39) {
    return {
      valid: false,
      status: 400,
      error:
        'Invalid GitHub username format: must be 39 characters or fewer.',
    };
  }

  if (
    username.startsWith('-') ||
    username.endsWith('-') ||
    username.includes('--')
  ) {
    return {
      valid: false,
      status: 400,
      error:
        'Invalid GitHub username format: cannot begin, end, or contain consecutive hyphens.',
    };
  }

  if (!GITHUB_USERNAME_REGEX.test(username)) {
    return {
      valid: false,
      status: 400,
      error:
        'Invalid GitHub username format: only alphanumeric characters and single hyphens are allowed.',
    };
  }

  return { valid: true, username };
}

export function resolveNegativeCacheTtlMs(
  overrideTtlMs?: number,
): number {
  if (
    typeof overrideTtlMs === 'number' &&
    Number.isFinite(overrideTtlMs) &&
    overrideTtlMs >= 0
  ) {
    return overrideTtlMs;
  }

  const envMs = Number(process.env.GITHUB_NEGATIVE_CACHE_TTL_MS);
  if (Number.isFinite(envMs) && envMs >= 0) {
    return envMs;
  }

  const envSec = Number(process.env.GITHUB_NOT_FOUND_TTL_SEC);
  if (Number.isFinite(envSec) && envSec >= 0) {
    return envSec * 1000;
  }

  return DEFAULT_NEGATIVE_CACHE_TTL_MS;
}

export interface NegativeCacheEntry {
  cacheKey: string;
  username: string;
  status: 404;
  message: string;
  cachedAt: number;
  expiresAt: number;
}

const negativeCacheStore = new Map<string, NegativeCacheEntry>();

export function clearGithubNegativeCache(): void {
  negativeCacheStore.clear();
}

export function getNegativeCacheEntry(
  cacheKey: string,
  now: number = Date.now(),
): NegativeCacheEntry | null {
  const entry = negativeCacheStore.get(cacheKey);
  if (!entry) return null;

  if (now >= entry.expiresAt) {
    negativeCacheStore.delete(cacheKey);
    return null;
  }

  return entry;
}

/**
 * Stores a confirmed upstream 404 result for the configured TTL.
 * Rejects/ignores any status other than 404 so transient errors (429, 403, 5xx, etc.)
 * are never recorded in the negative cache.
 */
export function recordConfirmedNotFound(
  params: {
    cacheKey: string;
    username: string;
    status: number;
    message?: string;
    ttlMs?: number;
    now?: number;
  },
): NegativeCacheEntry | null {
  if (params.status !== 404) {
    return null;
  }

  const ttlMs = resolveNegativeCacheTtlMs(params.ttlMs);
  if (ttlMs <= 0) {
    return null;
  }

  const now = params.now ?? Date.now();
  const entry: NegativeCacheEntry = {
    cacheKey: params.cacheKey,
    username: params.username.toLowerCase(),
    status: 404,
    message: params.message ?? `GitHub user "${params.username}" not found`,
    cachedAt: now,
    expiresAt: now + ttlMs,
  };

  if (negativeCacheStore.has(params.cacheKey)) {
    negativeCacheStore.delete(params.cacheKey);
  } else if (negativeCacheStore.size >= MAX_NEGATIVE_CACHE_ENTRIES) {
    const oldestKey = negativeCacheStore.keys().next().value;
    if (oldestKey !== undefined) {
      negativeCacheStore.delete(oldestKey);
    }
  }

  negativeCacheStore.set(params.cacheKey, entry);
  return entry;
}
