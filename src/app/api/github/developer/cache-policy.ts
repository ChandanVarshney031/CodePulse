import { createHash } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import {
  GITHUB_CACHE_PROFILES,
  getDeveloperCacheTags,
  getDeveloperPrimaryTag,
} from '@/lib/cache/github-cache-config';

export type GithubTokenClass = 'user' | 'server' | 'anonymous';

export type DeveloperCacheStatus =
  | 'HIT'
  | 'STALE'
  | 'MISS'
  | 'BYPASS'
  | 'INVALIDATED';

export interface GithubTokenContext {
  tokenClass: GithubTokenClass;
  token: string;
  cacheKey: string;
}

export interface DeveloperCacheEntry<T = unknown> {
  value: T;
  tags: string[];
  createdAt: number;
  revalidateAt: number;
  expiresAt: number;
}

export interface DeveloperCacheMetrics {
  hits: number;
  staleHits: number;
  misses: number;
  bypasses: number;
  invalidations: number;
  hitRate: number;
}

const DEFAULT_PROFILE = GITHUB_CACHE_PROFILES.githubDeveloper;
const MAX_CACHE_ENTRIES = 500;

const sharedDeveloperCache = new Map<string, DeveloperCacheEntry>();
const metricsState = {
  hits: 0,
  staleHits: 0,
  misses: 0,
  bypasses: 0,
  invalidations: 0,
};

/**
 * Extracts a Bearer token from an Authorization header if present and non-empty.
 */
export function parseBearerToken(authHeader: string | null): string | null {
  if (!authHeader || typeof authHeader !== 'string') {
    return null;
  }
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return null;
  }
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Builds a cache key partitioned by token class. User tokens are hashed into a
 * private key and never share cache entries with server tokens or other callers.
 */
export function buildGithubCacheKey(
  username: string,
  tokenClass: GithubTokenClass,
  token?: string,
): string {
  const normalizedUser = username.toLowerCase();
  if (tokenClass === 'user') {
    const tokenHash = createHash('sha256')
      .update(token || '', 'utf8')
      .digest('hex')
      .slice(0, 16);
    return `github:${normalizedUser}:user:${tokenHash}`;
  }
  return `github:${normalizedUser}:server`;
}

/**
 * Classifies the effective GitHub token (user Bearer token vs server GITHUB_TOKEN vs anonymous).
 */
export function classifyGithubToken(
  authHeader: string | null,
  serverToken: string | undefined = process.env.GITHUB_TOKEN,
  username = '',
): GithubTokenContext {
  const userToken = parseBearerToken(authHeader);
  if (userToken) {
    return {
      tokenClass: 'user',
      token: userToken,
      cacheKey: buildGithubCacheKey(username, 'user', userToken),
    };
  }

  const trimmedServer = serverToken?.trim() || '';
  if (trimmedServer) {
    return {
      tokenClass: 'server',
      token: trimmedServer,
      cacheKey: buildGithubCacheKey(username, 'server'),
    };
  }

  return {
    tokenClass: 'anonymous',
    token: '',
    cacheKey: buildGithubCacheKey(username, 'anonymous'),
  };
}

export type NextFetchRequestInit = RequestInit & {
  next?: { revalidate?: number | false; tags?: string[] };
};

/**
 * Returns fetch caching options isolated by token class using centralized TTLs:
 * - User-token requests skip Next.js shared cache completely (`cache: 'no-store'`).
 * - Server/anonymous requests use the centralized 1-hour shared cache lifetime and tags.
 */
export function buildGithubFetchOptions(
  username: string,
  tokenCtx: GithubTokenContext,
  options?: { includeAuthHeader?: boolean; extraHeaders?: Record<string, string> },
): NextFetchRequestInit {
  const includeAuth = options?.includeAuthHeader ?? true;
  const headers: Record<string, string> = {
    ...(options?.extraHeaders ?? {}),
    ...(includeAuth && tokenCtx.token
      ? { Authorization: `Bearer ${tokenCtx.token}` }
      : {}),
  };

  if (tokenCtx.tokenClass === 'user') {
    return {
      headers,
      cache: 'no-store',
    };
  }

  return {
    headers,
    next: {
      revalidate: DEFAULT_PROFILE.revalidate,
      tags: getDeveloperCacheTags(username),
    },
  };
}

/**
 * Builds HTTP response headers using centralized cache lifetimes.
 * Forbids shared CDN/proxy caching of user-scoped responses.
 */
export function getGithubApiBaseUrl(): string {
  return (process.env.GITHUB_API_BASE_URL || 'https://api.github.com').replace(
    /\/+$/,
    '',
  );
}

export function getContributionsApiBaseUrl(): string {
  return (
    process.env.GITHUB_CONTRIBUTIONS_API_URL ||
    'https://github-contributions-api.deno.dev'
  ).replace(/\/+$/, '');
}

export function buildProxyResponseHeaders(
  tokenClass: GithubTokenClass,
  cacheStatus?: DeveloperCacheStatus,
): Record<string, string> {
  if (tokenClass === 'user') {
    return {
      'Cache-Control': 'private, no-store, max-age=0',
      Vary: 'Authorization',
      'X-CodePulse-Cache': cacheStatus ?? 'BYPASS',
    };
  }
  return {
    'Cache-Control': `public, s-maxage=${DEFAULT_PROFILE.revalidate}, stale-while-revalidate=${DEFAULT_PROFILE.swrHeader}`,
    Vary: 'Authorization',
    ...(cacheStatus ? { 'X-CodePulse-Cache': cacheStatus } : {}),
  };
}

/**
 * Explicitly invalidates shared server cache entries and Next.js cache tags
 * for a username without affecting private user-token callers.
 */
export function invalidateDeveloperCache(username: string): void {
  const targetTags = new Set(getDeveloperCacheTags(username));
  for (const [key, entry] of sharedDeveloperCache.entries()) {
    if (entry.tags.some((tag) => targetTags.has(tag))) {
      sharedDeveloperCache.delete(key);
    }
  }
  metricsState.invalidations += 1;

  try {
    revalidateTag(getDeveloperPrimaryTag(username), { expire: 0 });
  } catch {
    // Safe fallback when invoked outside a Next.js request context
  }
}

export function clearDeveloperMemoryCache(): void {
  sharedDeveloperCache.clear();
}

export function resetDeveloperCacheMetrics(): void {
  metricsState.hits = 0;
  metricsState.staleHits = 0;
  metricsState.misses = 0;
  metricsState.bypasses = 0;
  metricsState.invalidations = 0;
}

export function getDeveloperCacheMetrics(): DeveloperCacheMetrics {
  const servedFromCache = metricsState.hits + metricsState.staleHits;
  const sharedLookups = servedFromCache + metricsState.misses;
  return {
    hits: metricsState.hits,
    staleHits: metricsState.staleHits,
    misses: metricsState.misses,
    bypasses: metricsState.bypasses,
    invalidations: metricsState.invalidations,
    hitRate:
      sharedLookups > 0
        ? Number((servedFromCache / sharedLookups).toFixed(4))
        : 0,
  };
}

function writeCacheEntry<T>(
  cacheKey: string,
  tags: string[],
  value: T,
  nowMs: number,
): void {
  if (sharedDeveloperCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = sharedDeveloperCache.keys().next().value;
    if (oldestKey !== undefined) {
      sharedDeveloperCache.delete(oldestKey);
    }
  }
  sharedDeveloperCache.set(cacheKey, {
    value,
    tags,
    createdAt: nowMs,
    revalidateAt: nowMs + DEFAULT_PROFILE.revalidate * 1000,
    expiresAt: nowMs + DEFAULT_PROFILE.expire * 1000,
  });
}

/**
 * Resolves a developer profile payload through a single unified cache boundary
 * governed by `GITHUB_CACHE_PROFILES.githubDeveloper`:
 * - User-token callers ALWAYS bypass shared cache (`BYPASS`).
 * - Fresh shared hits (< `revalidate`) return immediately with 0 upstream calls (`HIT`).
 * - Entries between `revalidate` and `expire` serve stale while refreshing (`STALE`).
 * - Cacheable responses exclude degraded/partial warnings or `statsCalculating` states.
 */
export async function resolveCachedDeveloperProfile<
  T extends { warnings?: string[]; statsCalculating?: boolean },
>(params: {
  username: string;
  tokenCtx: GithubTokenContext;
  force: boolean;
  compute: () => Promise<{ payload: T | null; status: number }>;
  shouldCache?: (payload: T) => boolean;
}): Promise<{
  payload: T | null;
  status: number;
  cacheStatus: DeveloperCacheStatus;
}> {
  const { username, tokenCtx, force, compute, shouldCache } = params;

  // Never share or cache user-token requests in shared cache
  if (tokenCtx.tokenClass === 'user') {
    metricsState.bypasses += 1;
    const computed = await compute();
    return { ...computed, cacheStatus: 'BYPASS' };
  }

  const tags = getDeveloperCacheTags(username);
  const nowMs = Date.now();

  if (force) {
    invalidateDeveloperCache(username);
  } else {
    const existing = sharedDeveloperCache.get(tokenCtx.cacheKey) as
      | DeveloperCacheEntry<T>
      | undefined;

    if (existing) {
      if (nowMs < existing.revalidateAt) {
        metricsState.hits += 1;
        return {
          payload: existing.value,
          status: 200,
          cacheStatus: 'HIT',
        };
      }

      if (nowMs < existing.expiresAt) {
        metricsState.staleHits += 1;
        // Revalidate cleanly in background while returning stale payload within `expire` window
        void compute()
          .then((fresh) => {
            if (
              fresh.status === 200 &&
              fresh.payload &&
              isCacheablePayload(fresh.payload, shouldCache)
            ) {
              writeCacheEntry(tokenCtx.cacheKey, tags, fresh.payload, Date.now());
            }
          })
          .catch(() => {
            // Keep existing stale entry until next refresh or expire deadline
          });
        return {
          payload: existing.value,
          status: 200,
          cacheStatus: 'STALE',
        };
      }

      // Past `expire` window: evict expired entry before recomputing
      sharedDeveloperCache.delete(tokenCtx.cacheKey);
    }
  }

  metricsState.misses += 1;
  const computed = await compute();

  if (
    computed.status === 200 &&
    computed.payload &&
    isCacheablePayload(computed.payload, shouldCache)
  ) {
    writeCacheEntry(tokenCtx.cacheKey, tags, computed.payload, Date.now());
  }

  return {
    ...computed,
    cacheStatus: force ? 'INVALIDATED' : 'MISS',
  };
}

function isCacheablePayload<
  T extends { warnings?: string[]; statsCalculating?: boolean },
>(payload: T, customCheck?: (payload: T) => boolean): boolean {
  if (payload.statsCalculating) return false;
  if (Array.isArray(payload.warnings) && payload.warnings.length > 0) {
    return false;
  }
  return customCheck ? customCheck(payload) : true;
}
