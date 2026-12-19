export interface CacheLifeProfile {
  stale: number;
  revalidate: number;
  expire: number;
  swrHeader: number;
}

/**
 * Single source of truth for GitHub proxy cache lifetimes (seconds).
 * Referenced by `next.config.ts` (`cacheLife`), `cache-policy.ts`, and `docs/caching.md`.
 */
export const GITHUB_CACHE_PROFILES = {
  githubDeveloper: {
    stale: 300, // 5 minutes client freshness window
    revalidate: 3600, // 1 hour server revalidation TTL (matches docs & s-maxage=3600)
    expire: 86400, // 24 hours hard expiration
    swrHeader: 60, // HTTP stale-while-revalidate header window
  },
} as const satisfies Record<string, CacheLifeProfile>;

export type GithubCacheProfileName = keyof typeof GITHUB_CACHE_PROFILES;

export function getDeveloperPrimaryTag(username: string): string {
  return `github-${username}`;
}

export function getDeveloperCacheTags(username: string): string[] {
  return [getDeveloperPrimaryTag(username), `${getDeveloperPrimaryTag(username)}:server`];
}
