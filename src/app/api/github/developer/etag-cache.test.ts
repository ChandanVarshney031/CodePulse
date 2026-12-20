import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearGithubEtagCache,
  conditionalGithubFetch,
  createGithubEtagMetrics,
  getGithubEtagCacheEntry,
} from './etag-cache';

describe('conditionalGithubFetch (#8656)', () => {
  beforeEach(() => {
    clearGithubEtagCache();
  });

  it('stores ETag on 200, sends If-None-Match on refresh, reuses body and extends freshness on 304', async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const ttlMs = 3_600_000;
    const url = 'https://api.github.com/users/octo-cat';
    const metrics1 = createGithubEtagMetrics();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 1, login: 'octo-cat', followers: 42 }), {
          status: 200,
          headers: { ETag: '"user-v1"', 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 304,
          headers: { ETag: '"user-v1-revalidated"' },
        }),
      );

    // 1. Initial 200 populates ETag entry
    const res1 = await conditionalGithubFetch(url, undefined, {
      cacheKey: 'github:octo-cat:server',
      fetchFn: fetchMock,
      ttlMs,
      now,
      metrics: metrics1,
    });

    expect(res1.status).toBe(200);
    expect(await res1.json()).toEqual({ id: 1, login: 'octo-cat', followers: 42 });
    expect(metrics1.freshFetches).toBe(1);
    expect(metrics1.notModifiedHits).toBe(0);

    const firstCallHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(firstCallHeaders['If-None-Match']).toBeUndefined();

    const initialEntry = getGithubEtagCacheEntry('github:octo-cat:server', url);
    expect(initialEntry?.etag).toBe('"user-v1"');
    expect(initialEntry?.expiresAt).toBe(1_000_000 + ttlMs);

    // Advance time past initial TTL and refresh
    clock = 1_000_000 + ttlMs + 5_000;
    const metrics2 = createGithubEtagMetrics();

    const res2 = await conditionalGithubFetch(url, undefined, {
      cacheKey: 'github:octo-cat:server',
      fetchFn: fetchMock,
      ttlMs,
      now,
      metrics: metrics2,
    });

    expect(res2.status).toBe(200);
    expect(res2.headers.get('x-github-etag-status')).toBe('304-reused');
    expect(await res2.json()).toEqual({ id: 1, login: 'octo-cat', followers: 42 });
    expect(metrics2.notModifiedHits).toBe(1);
    expect(metrics2.rateLimitSaved).toBe(1);
    expect(metrics2.freshFetches).toBe(0);

    const secondCallHeaders = fetchMock.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(secondCallHeaders['If-None-Match']).toBe('"user-v1"');

    const extendedEntry = getGithubEtagCacheEntry('github:octo-cat:server', url);
    expect(extendedEntry?.etag).toBe('"user-v1-revalidated"');
    expect(extendedEntry?.cachedAt).toBe(clock);
    expect(extendedEntry?.expiresAt).toBe(clock + ttlMs);
  });

  it('replaces cached body and ETag when upstream returns 200 after resource changes', async () => {
    const url = 'https://api.github.com/users/octo-cat/repos?per_page=100';
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ name: 'a', stargazers_count: 5 }]), {
          status: 200,
          headers: { ETag: '"repos-v1"' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ name: 'a', stargazers_count: 12 }]), {
          status: 200,
          headers: { ETag: '"repos-v2"' },
        }),
      );

    const res1 = await conditionalGithubFetch(url, undefined, {
      cacheKey: 'github:octo-cat:server',
      fetchFn: fetchMock,
    });
    expect(await res1.json()).toEqual([{ name: 'a', stargazers_count: 5 }]);

    const res2 = await conditionalGithubFetch(url, undefined, {
      cacheKey: 'github:octo-cat:server',
      fetchFn: fetchMock,
    });
    expect(res2.headers.get('x-github-etag-status')).toBe('200-stored');
    expect(await res2.json()).toEqual([{ name: 'a', stargazers_count: 12 }]);
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toMatchObject({
      'If-None-Match': '"repos-v1"',
    });
    expect(getGithubEtagCacheEntry('github:octo-cat:server', url)?.etag).toBe('"repos-v2"');
  });

  it('does not send If-None-Match when ETag is missing on 200', async () => {
    const url = 'https://api.github.com/users/octo-cat/events/public?per_page=50';
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ type: 'PushEvent' }]), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ type: 'PullRequestEvent' }]), { status: 200 }),
      );

    const res1 = await conditionalGithubFetch(url, undefined, {
      cacheKey: 'github:octo-cat:server',
      fetchFn: fetchMock,
    });
    expect(res1.headers.get('x-github-etag-status')).toBe('200-no-etag');
    expect(getGithubEtagCacheEntry('github:octo-cat:server', url)).toBeUndefined();

    const res2 = await conditionalGithubFetch(url, undefined, {
      cacheKey: 'github:octo-cat:server',
      fetchFn: fetchMock,
    });
    expect(await res2.json()).toEqual([{ type: 'PullRequestEvent' }]);
    const secondHeaders = fetchMock.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(secondHeaders['If-None-Match']).toBeUndefined();
  });
});
