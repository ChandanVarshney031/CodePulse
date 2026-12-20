import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_LANGUAGE_REPOS,
  aggregateDeveloperLanguages,
  allocateRoundedPercentages,
  clearLanguageAggregationCache,
  type RepoForLanguageAggregation,
} from './languages';

describe('Developer language byte aggregation (#8648)', () => {
  beforeEach(() => {
    clearLanguageAggregationCache();
  });

  it('rounds arbitrary proportions using largest remainder so percentages sum to 100%', () => {
    expect(allocateRoundedPercentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateRoundedPercentages([1000, 1000, 1000]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(allocateRoundedPercentages([701, 200, 99])).toEqual([70, 20, 10]);
    expect(allocateRoundedPercentages([1, 2, 3])).toEqual([17, 33, 50]);
    expect(allocateRoundedPercentages([500])).toEqual([100]);
  });

  it('aggregates bytes across active repos instead of weighting primary languages equally', async () => {
    // Repo 1 has Python primary language but larger TypeScript frontend; Repo 2 is small Go CLI
    const repos: RepoForLanguageAggregation[] = [
      { name: 'fullstack-app', language: 'Python', stargazers_count: 40, fork: false, private: false },
      { name: 'small-cli', language: 'Go', stargazers_count: 10, fork: false, private: false },
      { name: 'forked-huge', language: 'Java', stargazers_count: 999, fork: true, private: false },
    ];

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/fullstack-app/languages')) {
        return new Response(JSON.stringify({ TypeScript: 80000, Python: 15000 }), { status: 200 });
      }
      if (url.includes('/small-cli/languages')) {
        return new Response(JSON.stringify({ Go: 5000 }), { status: 200 });
      }
      return new Response(JSON.stringify({ Java: 500000 }), { status: 200 });
    });

    const res = await aggregateDeveloperLanguages({
      owner: 'alice',
      repos,
      fetchOptions: { headers: {}, next: { revalidate: 3600 } },
      cacheKey: 'github:alice:server',
      fetchFn: fetchMock,
    });

    expect(res.source).toBe('bytes');
    expect(res.repositoriesScanned).toBe(2);
    expect(res.totalBytes).toBe(100000);
    // Forked repo was excluded so only 2 API calls made
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.topLanguages).toEqual([
      { name: 'TypeScript', count: 80, bytes: 80000, percentage: 80 },
      { name: 'Python', count: 15, bytes: 15000, percentage: 15 },
      { name: 'Go', count: 5, bytes: 5000, percentage: 5 },
    ]);
  });

  it('bounds upstream /languages calls to MAX_LANGUAGE_REPOS and serves cached results within TTL', async () => {
    const manyRepos: RepoForLanguageAggregation[] = Array.from({ length: 12 }, (_, idx) => ({
      name: `repo-${idx}`,
      language: 'TypeScript',
      stargazers_count: 100 - idx,
      fork: false,
      private: false,
    }));

    let clock = 1_000_000;
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ TypeScript: 1000, CSS: 500 }), { status: 200 }),
    );
    // Use mockImplementation so each call gets an unconsumed Response
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ TypeScript: 1000, CSS: 500 }), { status: 200 }),
    );

    const first = await aggregateDeveloperLanguages({
      owner: 'alice',
      repos: manyRepos,
      fetchOptions: { headers: {}, next: { revalidate: 3600 } },
      cacheKey: 'github:alice:server',
      fetchFn: fetchMock,
      now: () => clock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(MAX_LANGUAGE_REPOS);
    expect(first.cached).toBe(false);
    expect(first.topLanguages.reduce((sum, l) => sum + (l.percentage ?? 0), 0)).toBe(100);

    // Repeat call within TTL hits cache without issuing new upstream API requests
    clock += 60_000;
    const second = await aggregateDeveloperLanguages({
      owner: 'alice',
      repos: manyRepos,
      fetchOptions: { headers: {}, next: { revalidate: 3600 } },
      cacheKey: 'github:alice:server',
      fetchFn: fetchMock,
      now: () => clock,
    });

    expect(second.cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(MAX_LANGUAGE_REPOS);
  });

  it('falls back cleanly to primary repository languages when /languages calls fail', async () => {
    const repos: RepoForLanguageAggregation[] = [
      { name: 'repo-a', language: 'Python', stargazers_count: 20, fork: false, private: false },
      { name: 'repo-b', language: 'Python', stargazers_count: 10, fork: false, private: false },
      { name: 'repo-c', language: 'Rust', stargazers_count: 5, fork: false, private: false },
    ];

    const failingFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('Rate limit'));

    const res = await aggregateDeveloperLanguages({
      owner: 'alice',
      repos,
      fetchOptions: { headers: {} },
      cacheKey: 'github:alice:server',
      fetchFn: failingFetch,
    });

    expect(res.source).toBe('fallback');
    expect(res.totalBytes).toBe(0);
    expect(res.topLanguages).toEqual([
      { name: 'Python', count: 2 },
      { name: 'Rust', count: 1 },
    ]);
  });
});
