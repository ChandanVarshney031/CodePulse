export const DEFAULT_GITHUB_ETAG_TTL_MS = 3600 * 1000;
const MAX_ETAG_CACHE_ENTRIES = 1000;

export interface GithubEtagCacheEntry {
  cacheKey: string;
  url: string;
  etag: string;
  bodyText: string;
  status: number;
  contentType: string | null;
  cachedAt: number;
  expiresAt: number;
}

export interface GithubEtagMetrics {
  requestsSent: number;
  notModifiedHits: number;
  freshFetches: number;
  rateLimitSaved: number;
  latestExpiresAt: number;
}

export function createGithubEtagMetrics(): GithubEtagMetrics {
  return {
    requestsSent: 0,
    notModifiedHits: 0,
    freshFetches: 0,
    rateLimitSaved: 0,
    latestExpiresAt: 0,
  };
}

const etagStore = new Map<string, GithubEtagCacheEntry>();

function buildStoreKey(cacheKey: string, url: string): string {
  return `${cacheKey}::${url}`;
}

export function clearGithubEtagCache(): void {
  etagStore.clear();
}

export function getGithubEtagCacheEntry(
  cacheKey: string,
  url: string,
): GithubEtagCacheEntry | undefined {
  return etagStore.get(buildStoreKey(cacheKey, url));
}

function setGithubEtagCacheEntry(
  entry: GithubEtagCacheEntry,
): void {
  const key = buildStoreKey(entry.cacheKey, entry.url);
  if (etagStore.has(key)) {
    etagStore.delete(key);
  } else if (etagStore.size >= MAX_ETAG_CACHE_ENTRIES) {
    const oldestKey = etagStore.keys().next().value;
    if (oldestKey !== undefined) {
      etagStore.delete(oldestKey);
    }
  }
  etagStore.set(key, entry);
}

function normalizeEtag(etag: string | null): string | null {
  if (!etag) return null;
  const trimmed = etag.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mergeHeadersWithIfNoneMatch(
  existingHeaders: HeadersInit | undefined,
  etag: string | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (existingHeaders instanceof Headers) {
    existingHeaders.forEach((value, key) => {
      out[key] = value;
    });
  } else if (Array.isArray(existingHeaders)) {
    for (const [key, value] of existingHeaders) {
      out[key] = value;
    }
  } else if (existingHeaders && typeof existingHeaders === 'object') {
    for (const [key, value] of Object.entries(existingHeaders)) {
      if (value !== undefined) {
        out[key] = String(value);
      }
    }
  }

  if (etag) {
    out['If-None-Match'] = etag;
  }
  return out;
}

export interface ConditionalGithubFetchOptions {
  cacheKey: string;
  fetchFn?: typeof fetch;
  ttlMs?: number;
  now?: () => number;
  metrics?: GithubEtagMetrics;
}

/**
 * Executes a conditional GitHub REST GET request using stored ETag / If-None-Match.
 * - Sends `If-None-Match` when a cached ETag exists for `(cacheKey, url)`.
 * - On `304 Not Modified`, reuses the cached response body, extends its freshness (`expiresAt`),
 *   and increments `metrics.notModifiedHits` / `metrics.rateLimitSaved`.
 * - On `200 OK`, stores the response body when an `ETag` header is present, or clears any stale
 *   entry if the response omitted `ETag`.
 */
export async function conditionalGithubFetch(
  url: string,
  init: RequestInit | undefined,
  options: ConditionalGithubFetchOptions,
): Promise<Response> {
  const fetchFn = options.fetchFn ?? fetch;
  const ttlMs = options.ttlMs ?? DEFAULT_GITHUB_ETAG_TTL_MS;
  const nowFn = options.now ?? Date.now;
  const metrics = options.metrics;
  const existing = getGithubEtagCacheEntry(options.cacheKey, url);

  const requestHeaders = mergeHeadersWithIfNoneMatch(
    init?.headers,
    existing?.etag ?? null,
  );
  const nextInit: RequestInit = {
    ...(init ?? {}),
    headers: requestHeaders,
  };

  if (metrics) {
    metrics.requestsSent += 1;
  }

  const res = await fetchFn(url, nextInit);

  if (res.status === 304 && existing) {
    const refreshedAt = nowFn();
    const newExpiresAt = refreshedAt + ttlMs;
    const updatedEtag = normalizeEtag(res.headers.get('etag')) ?? existing.etag;

    setGithubEtagCacheEntry({
      ...existing,
      etag: updatedEtag,
      cachedAt: refreshedAt,
      expiresAt: newExpiresAt,
    });

    if (metrics) {
      metrics.notModifiedHits += 1;
      metrics.rateLimitSaved += 1;
      metrics.latestExpiresAt = Math.max(metrics.latestExpiresAt, newExpiresAt);
    }

    const replayHeaders = new Headers(res.headers);
    if (existing.contentType && !replayHeaders.has('content-type')) {
      replayHeaders.set('content-type', existing.contentType);
    } else if (!replayHeaders.has('content-type')) {
      replayHeaders.set('content-type', 'application/json');
    }
    replayHeaders.set('x-github-etag-status', '304-reused');

    return new Response(existing.bodyText, {
      status: 200,
      statusText: 'OK',
      headers: replayHeaders,
    });
  }

  if (res.status === 200) {
    const bodyText = await res.text();
    const etag = normalizeEtag(res.headers.get('etag'));
    const capturedAt = nowFn();
    const expiresAt = capturedAt + ttlMs;

    if (etag) {
      setGithubEtagCacheEntry({
        cacheKey: options.cacheKey,
        url,
        etag,
        bodyText,
        status: 200,
        contentType: res.headers.get('content-type'),
        cachedAt: capturedAt,
        expiresAt,
      });
      if (metrics) {
        metrics.latestExpiresAt = Math.max(metrics.latestExpiresAt, expiresAt);
      }
    } else {
      etagStore.delete(buildStoreKey(options.cacheKey, url));
    }

    if (metrics) {
      metrics.freshFetches += 1;
    }

    const cloneHeaders = new Headers(res.headers);
    cloneHeaders.set('x-github-etag-status', etag ? '200-stored' : '200-no-etag');

    return new Response(bodyText, {
      status: res.status,
      statusText: res.statusText,
      headers: cloneHeaders,
    });
  }

  return res;
}
