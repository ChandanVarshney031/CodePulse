import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { revalidateTag } from 'next/cache';
import nextConfig from '../../../../../next.config';
import {
  GITHUB_CACHE_PROFILES,
  getDeveloperCacheTags,
  getDeveloperPrimaryTag,
} from '@/lib/cache/github-cache-config';
import {
  clearDeveloperMemoryCache,
  getDeveloperCacheMetrics,
  resetDeveloperCacheMetrics,
} from './cache-policy';
import { clearForceRefreshStore } from './force-refresh-guard';
import { GET } from './route';

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
}));

function mockGithubUpstream(overrides?: {
  commitsCount?: () => number;
  secondaryFail?: boolean;
}) {
  return vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/users/octocat')) {
      return new Response(
        JSON.stringify({
          id: 1,
          login: 'octocat',
          name: 'The Octocat',
          followers: 100,
          public_repos: 2,
          created_at: '2011-01-25T18:44:36Z',
        }),
        { status: 200 },
      );
    }
    if (overrides?.secondaryFail) {
      return new Response('rate limited', { status: 503 });
    }
    if (url.includes('/users/octocat/repos')) {
      return new Response(
        JSON.stringify([
          {
            name: 'hello-world',
            stargazers_count: 10,
            language: 'TypeScript',
            fork: false,
            private: false,
          },
        ]),
        { status: 200 },
      );
    }
    if (url.includes('/search/commits')) {
      return new Response(
        JSON.stringify({
          total_count: overrides?.commitsCount ? overrides.commitsCount() : 42,
        }),
        { status: 200 },
      );
    }
    if (url.includes('/search/')) {
      return new Response(JSON.stringify({ total_count: 7 }), { status: 200 });
    }
    if (url.includes('github-contributions-api')) {
      return new Response(JSON.stringify({ contributions: [] }), {
        status: 200,
      });
    }
    if (url.includes('/graphql')) {
      return new Response(JSON.stringify({ data: { user: null } }), {
        status: 200,
      });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  });
}

describe('GitHub Developer Proxy Next.js 16 Cache Boundary (#8660)', () => {
  const originalGithubToken = process.env.GITHUB_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T12:00:00.000Z'));
    clearDeveloperMemoryCache();
    resetDeveloperCacheMetrics();
    clearForceRefreshStore();
    delete process.env.INTERNAL_API_URL;
    delete process.env.NEXT_PUBLIC_API_URL;
    process.env.GITHUB_TOKEN = 'ghp_server_shared';
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalGithubToken !== undefined) {
      process.env.GITHUB_TOKEN = originalGithubToken;
    } else {
      delete process.env.GITHUB_TOKEN;
    }
  });

  it('declares cache lifetimes in one place matching next.config.ts cacheLife profile', () => {
    const profile = GITHUB_CACHE_PROFILES.githubDeveloper;
    expect(profile).toEqual({
      stale: 300,
      revalidate: 3600,
      expire: 86400,
      swrHeader: 60,
    });
    expect(nextConfig.cacheLife?.githubDeveloper).toEqual({
      stale: profile.stale,
      revalidate: profile.revalidate,
      expire: profile.expire,
    });
    expect(getDeveloperPrimaryTag('octocat')).toBe('github-octocat');
    expect(getDeveloperCacheTags('octocat')).toEqual([
      'github-octocat',
      'github-octocat:server',
    ]);
  });

  it('serves subsequent requests within revalidate window from unified cache with zero upstream fetches', async () => {
    const fetchSpy = mockGithubUpstream();

    try {
      // Request 1 -> Cold MISS
      const res1 = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );
      expect(res1.status).toBe(200);
      expect(res1.headers.get('X-CodePulse-Cache')).toBe('MISS');
      expect(res1.headers.get('Cache-Control')).toContain(
        `s-maxage=${GITHUB_CACHE_PROFILES.githubDeveloper.revalidate}`,
      );
      const coldCalls = fetchSpy.mock.calls.length;
      expect(coldCalls).toBeGreaterThan(5);

      // Advance 59m59s (1 second before 3600s boundary) -> HIT with 0 upstream calls
      fetchSpy.mockClear();
      vi.advanceTimersByTime((GITHUB_CACHE_PROFILES.githubDeveloper.revalidate - 1) * 1000);

      const res2 = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );
      expect(res2.status).toBe(200);
      expect(res2.headers.get('X-CodePulse-Cache')).toBe('HIT');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('handles revalidate (SWR) and hard expire boundaries cleanly', async () => {
    let commitSeq = 42;
    const fetchSpy = mockGithubUpstream({ commitsCount: () => commitSeq });

    try {
      const first = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );
      expect(first.headers.get('X-CodePulse-Cache')).toBe('MISS');
      expect((await first.json()).stats.totalCommits).toBe(42);

      // At exactly revalidate boundary (3600s) -> returns STALE immediately and refreshes in background
      commitSeq = 77;
      vi.advanceTimersByTime(GITHUB_CACHE_PROFILES.githubDeveloper.revalidate * 1000);
      const staleRes = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );
      expect(staleRes.headers.get('X-CodePulse-Cache')).toBe('STALE');
      expect((await staleRes.json()).stats.totalCommits).toBe(42);

      // Flush background revalidation promises -> next request hits updated value
      await vi.advanceTimersByTimeAsync(10);
      fetchSpy.mockClear();
      const refreshedHit = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );
      expect(refreshedHit.headers.get('X-CodePulse-Cache')).toBe('HIT');
      expect((await refreshedHit.json()).stats.totalCommits).toBe(77);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Advance past hard expire boundary (86400s) -> hard MISS blocking fetch
      commitSeq = 99;
      vi.advanceTimersByTime(GITHUB_CACHE_PROFILES.githubDeveloper.expire * 1000);
      const expiredRes = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );
      expect(expiredRes.headers.get('X-CodePulse-Cache')).toBe('MISS');
      expect((await expiredRes.json()).stats.totalCommits).toBe(99);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('evicts shared server cache on force=true while keeping user-token callers isolated', async () => {
    let commitSeq = 10;
    const fetchSpy = mockGithubUpstream({ commitsCount: () => commitSeq });

    try {
      await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );

      // User-token caller must bypass shared cache even when entry exists
      commitSeq = 999;
      const userRes = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat', {
          headers: { Authorization: 'Bearer ghp_user_private' },
        }),
      );
      expect(userRes.headers.get('X-CodePulse-Cache')).toBe('BYPASS');
      expect(userRes.headers.get('Cache-Control')).toBe(
        'private, no-store, max-age=0',
      );
      expect((await userRes.json()).stats.totalCommits).toBe(999);
      expect(revalidateTag).not.toHaveBeenCalled();

      // Forced refresh as anonymous/server invalidates tag and refreshes shared cache
      commitSeq = 55;
      const forcedRes = await GET(
        new Request(
          'http://localhost:3000/api/github/developer?username=octocat&force=true',
        ),
      );
      expect(forcedRes.headers.get('X-CodePulse-Cache')).toBe('INVALIDATED');
      expect(revalidateTag).toHaveBeenCalledWith('github-octocat', { expire: 0 });
      expect((await forcedRes.json()).stats.totalCommits).toBe(55);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('does not poison shared cache with degraded/partial secondary upstream failures', async () => {
    let shouldFail = true;
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/users/octocat')) {
        return new Response(
          JSON.stringify({ id: 1, login: 'octocat', followers: 5, public_repos: 1 }),
          { status: 200 },
        );
      }
      if (shouldFail) {
        return new Response('rate limited', { status: 503 });
      }
      if (url.includes('/search/commits')) {
        return new Response(JSON.stringify({ total_count: 88 }), { status: 200 });
      }
      if (url.includes('/search/')) {
        return new Response(JSON.stringify({ total_count: 3 }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    try {
      const degraded = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );
      expect(degraded.status).toBe(200);
      const degradedJson = await degraded.json();
      expect(degradedJson.warnings.length).toBeGreaterThan(0);

      // Recovery on next call because degraded payload was not cached
      shouldFail = false;
      const recovered = await GET(
        new Request('http://localhost:3000/api/github/developer?username=octocat'),
      );
      expect(recovered.headers.get('X-CodePulse-Cache')).toBe('MISS');
      const recoveredJson = await recovered.json();
      expect(recoveredJson.warnings).toBeUndefined();
      expect(recoveredJson.stats.totalCommits).toBe(88);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('measures cache hit rate and upstream fetch reduction across 20 simulated proxy requests', async () => {
    const fetchSpy = mockGithubUpstream();
    try {
      const totalRequests = 20;
      for (let i = 0; i < totalRequests; i++) {
        // 1 cold + 17 warm hits (< 1h) + 1 SWR hit (at +1h) + 1 post-refresh hit
        if (i === 18) {
          vi.advanceTimersByTime(GITHUB_CACHE_PROFILES.githubDeveloper.revalidate * 1000);
        }
        await GET(
          new Request('http://localhost:3000/api/github/developer?username=octocat'),
        );
        if (i === 18) {
          await vi.advanceTimersByTimeAsync(10);
        }
      }

      const metrics = getDeveloperCacheMetrics();
      // 19 / 20 requests served from cache boundary (95.0% hit rate vs 0% cold Route Handler hit rate without unified boundary)
      expect(metrics.hitRate).toBe(0.95);
      expect(metrics.misses).toBe(1);
      expect(metrics.hits + metrics.staleHits).toBe(19);
      // Only 2 upstream fetch cycles (initial cold miss + 1 background SWR refresh) vs 20 uncached cycles
      const userEndpointFetches = fetchSpy.mock.calls.filter((call) =>
        String(call[0]).endsWith('/users/octocat'),
      ).length;
      expect(userEndpointFetches).toBe(2);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
