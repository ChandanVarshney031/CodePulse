import type { NextFetchRequestInit } from './cache-policy';

export const MAX_LANGUAGE_REPOS = 6;
export const TOP_LANGUAGE_LIMIT = 3;
export const LANGUAGE_CACHE_TTL_MS = 3600 * 1000;
const MAX_LANGUAGE_CACHE_ENTRIES = 500;

export interface RepoForLanguageAggregation {
  name: string;
  private?: boolean;
  fork?: boolean;
  archived?: boolean;
  stargazers_count?: number;
  pushed_at?: string | null;
  updated_at?: string | null;
  size?: number;
  language?: string | null;
}

export interface AggregatedLanguageEntry {
  name: string;
  count: number;
  bytes?: number;
  percentage?: number;
}

export interface LanguageAggregationResult {
  topLanguages: AggregatedLanguageEntry[];
  source: 'bytes' | 'fallback';
  repositoriesScanned: number;
  totalBytes: number;
  cached: boolean;
}

interface CachedLanguageSummary {
  result: LanguageAggregationResult;
  expiresAt: number;
}

const languageCache = new Map<string, CachedLanguageSummary>();

export function clearLanguageAggregationCache(): void {
  languageCache.clear();
}

/**
 * Allocates integer percentages using the Largest Remainder (Hamilton) method
 * so positive slices always sum cleanly to 100%.
 */
export function allocateRoundedPercentages(values: number[]): number[] {
  if (values.length === 0) return [];
  const safeValues = values.map((v) =>
    Number.isFinite(v) && v > 0 ? v : 0,
  );
  const total = safeValues.reduce((sum, v) => sum + v, 0);
  if (total <= 0) {
    return safeValues.map(() => 0);
  }

  const exact = safeValues.map((v) => (v / total) * 100);
  const floored = exact.map((e) => Math.floor(e));
  let remainder = 100 - floored.reduce((sum, v) => sum + v, 0);

  const orderByFraction = exact
    .map((e, index) => ({ index, frac: e - floored[index], value: safeValues[index] }))
    .sort((a, b) => {
      if (b.frac !== a.frac) return b.frac - a.frac;
      return b.value - a.value;
    });

  for (let i = 0; i < orderByFraction.length && remainder > 0; i += 1) {
    floored[orderByFraction[i].index] += 1;
    remainder -= 1;
  }

  return floored;
}

/**
 * Selects up to `maxRepos` most active non-fork, non-archived, non-private repos.
 */
export function selectActiveReposForLanguages<T extends RepoForLanguageAggregation>(
  repos: T[],
  maxRepos = MAX_LANGUAGE_REPOS,
): T[] {
  const candidates = repos.filter(
    (r) => r && !r.private && !r.fork && !r.archived,
  );

  return [...candidates]
    .sort((a, b) => {
      const aTime = Date.parse(a.pushed_at || a.updated_at || '') || 0;
      const bTime = Date.parse(b.pushed_at || b.updated_at || '') || 0;
      const aStars = a.stargazers_count || 0;
      const bStars = b.stargazers_count || 0;
      if (bStars !== aStars) return bStars - aStars;
      return bTime - aTime;
    })
    .slice(0, Math.max(0, maxRepos));
}

/**
 * Legacy fallback: counts each non-fork public repository's primary `language`.
 */
export function buildPrimaryLanguageFallback(
  repos: RepoForLanguageAggregation[],
  limit = TOP_LANGUAGE_LIMIT,
): AggregatedLanguageEntry[] {
  const counts: Record<string, number> = {};
  for (const r of repos) {
    if (r?.language && !r.fork && !r.private) {
      counts[r.language] = (counts[r.language] || 0) + 1;
    }
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function isPlainLanguageByteMap(payload: unknown): payload is Record<string, number> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return false;
  }
  const entries = Object.entries(payload as Record<string, unknown>);
  return entries.length > 0 && entries.every(([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
}

export async function aggregateDeveloperLanguages(params: {
  owner: string;
  repos: RepoForLanguageAggregation[];
  fetchOptions: NextFetchRequestInit;
  cacheKey: string;
  allowInMemoryCache?: boolean;
  bypassCacheRead?: boolean;
  maxRepos?: number;
  limit?: number;
  fetchFn?: typeof fetch;
  now?: () => number;
}): Promise<LanguageAggregationResult> {
  const {
    owner,
    repos,
    fetchOptions,
    cacheKey,
    allowInMemoryCache = true,
    bypassCacheRead = false,
    maxRepos = MAX_LANGUAGE_REPOS,
    limit = TOP_LANGUAGE_LIMIT,
    fetchFn = fetch,
    now = Date.now,
  } = params;

  if (allowInMemoryCache && !bypassCacheRead) {
    const cached = languageCache.get(cacheKey);
    if (cached && now() < cached.expiresAt) {
      return { ...cached.result, cached: true };
    }
  }

  const activeRepos = selectActiveReposForLanguages(repos, maxRepos);
  const byteTotals: Record<string, number> = {};
  let repositoriesScanned = 0;

  if (activeRepos.length > 0) {
    const encodedOwner = encodeURIComponent(owner);
    const results = await Promise.all(
      activeRepos.map(async (repo) => {
        try {
          const url = `https://api.github.com/repos/${encodedOwner}/${encodeURIComponent(repo.name)}/languages`;
          const res = await fetchFn(url, fetchOptions);
          if (!res.ok) return null;
          const body = (await res.json()) as unknown;
          if (!isPlainLanguageByteMap(body)) return null;
          return body;
        } catch {
          return null;
        }
      }),
    );

    for (const byteMap of results) {
      if (!byteMap) continue;
      repositoriesScanned += 1;
      for (const [lang, bytes] of Object.entries(byteMap)) {
        if (bytes > 0) {
          byteTotals[lang] = (byteTotals[lang] || 0) + bytes;
        }
      }
    }
  }

  const sortedLanguages = Object.entries(byteTotals).sort((a, b) => b[1] - a[1]);
  const totalBytes = sortedLanguages.reduce((sum, [, bytes]) => sum + bytes, 0);

  let result: LanguageAggregationResult;
  if (totalBytes > 0 && sortedLanguages.length > 0) {
    const topSlice = sortedLanguages.slice(0, limit);
    const percentages = allocateRoundedPercentages(topSlice.map(([, b]) => b));
    result = {
      topLanguages: topSlice.map(([name, bytes], idx) => ({
        name,
        count: percentages[idx],
        bytes,
        percentage: percentages[idx],
      })),
      source: 'bytes',
      repositoriesScanned,
      totalBytes,
      cached: false,
    };
  } else {
    result = {
      topLanguages: buildPrimaryLanguageFallback(repos, limit),
      source: 'fallback',
      repositoriesScanned: 0,
      totalBytes: 0,
      cached: false,
    };
  }

  if (allowInMemoryCache) {
    if (languageCache.has(cacheKey)) {
      languageCache.delete(cacheKey);
    } else if (languageCache.size >= MAX_LANGUAGE_CACHE_ENTRIES) {
      const oldest = languageCache.keys().next().value;
      if (oldest !== undefined) languageCache.delete(oldest);
    }
    languageCache.set(cacheKey, {
      result,
      expiresAt: now() + LANGUAGE_CACHE_TTL_MS,
    });
  }

  return result;
}
