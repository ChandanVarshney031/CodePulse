import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearCompetitiveProfileCache,
  fetchCompetitiveProfile,
  resolveCompetitiveCacheTtlMs,
  validateCompetitiveUsername,
} from './competitive-programming';

describe('Competitive programming public profile fetcher (#8408)', () => {
  const origTtlMs = process.env.COMPETITIVE_PROFILE_CACHE_TTL_MS;
  const origTtlSec = process.env.COMPETITIVE_PROFILE_CACHE_TTL_SEC;

  beforeEach(() => {
    clearCompetitiveProfileCache();
    delete process.env.COMPETITIVE_PROFILE_CACHE_TTL_MS;
    delete process.env.COMPETITIVE_PROFILE_CACHE_TTL_SEC;
  });

  afterEach(() => {
    if (origTtlMs !== undefined) process.env.COMPETITIVE_PROFILE_CACHE_TTL_MS = origTtlMs;
    else delete process.env.COMPETITIVE_PROFILE_CACHE_TTL_MS;
    if (origTtlSec !== undefined) process.env.COMPETITIVE_PROFILE_CACHE_TTL_SEC = origTtlSec;
    else delete process.env.COMPETITIVE_PROFILE_CACHE_TTL_SEC;
  });

  it('validates public usernames and rejects URLs or credentials', () => {
    expect(validateCompetitiveUsername('leetcode', '  neal_wu  ')).toEqual({
      valid: true,
      username: 'neal_wu',
    });
    expect(validateCompetitiveUsername('codeforces', 'tourist')).toEqual({
      valid: true,
      username: 'tourist',
    });

    const urlCheck = validateCompetitiveUsername('leetcode', 'https://leetcode.com/u/neal_wu');
    expect(urlCheck.valid).toBe(false);
    if (!urlCheck.valid) expect(urlCheck.error).toMatch(/public handle only/i);

    const credCheck = validateCompetitiveUsername('codechef', 'user@example.com');
    expect(credCheck.valid).toBe(false);
  });

  it('fetches LeetCode, Codeforces, and CodeChef public stats and caches for configurable TTL', async () => {
    process.env.COMPETITIVE_PROFILE_CACHE_TTL_SEC = '600';
    expect(resolveCompetitiveCacheTtlMs()).toBe(600_000);

    let clock = 1_000_000;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('leetcode.com/graphql')) {
        return new Response(
          JSON.stringify({
            data: {
              matchedUser: {
                username: 'neal_wu',
                submitStatsGlobal: {
                  acSubmissionNum: [
                    { difficulty: 'All', count: 512 },
                    { difficulty: 'Hard', count: 140 },
                  ],
                },
              },
              userContestRanking: { rating: 3120.4 },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('codeforces.com/api/user.info')) {
        return new Response(
          JSON.stringify({
            status: 'OK',
            result: [{ handle: 'tourist', rating: 3750 }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('codeforces.com/api/user.status')) {
        return new Response(
          JSON.stringify({
            status: 'OK',
            result: [
              { verdict: 'OK', problem: { contestId: 100, index: 'A' } },
              { verdict: 'OK', problem: { contestId: 100, index: 'A' } }, // duplicate submission deduplicated
              { verdict: 'WRONG_ANSWER', problem: { contestId: 100, index: 'B' } },
              { verdict: 'OK', problem: { contestId: 100, index: 'C' } },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        `<div class="rating-number">2145</div><div>Total Problems Solved: 184</div>`,
        { status: 200, headers: { 'Content-Type': 'text/html' } },
      );
    });

    const lc = await fetchCompetitiveProfile('leetcode', 'neal_wu', {
      fetchFn: fetchMock,
      now: () => clock,
    });
    expect(lc).toMatchObject({
      platform: 'leetcode',
      username: 'neal_wu',
      status: 'ok',
      rating: 3120,
      solvedCount: 512,
      cached: false,
    });

    // Repeat within TTL hits cache without re-fetching
    clock += 120_000;
    const lcCached = await fetchCompetitiveProfile('leetcode', 'neal_wu', {
      fetchFn: fetchMock,
      now: () => clock,
    });
    expect(lcCached.cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const cf = await fetchCompetitiveProfile('codeforces', 'tourist', {
      fetchFn: fetchMock,
      now: () => clock,
    });
    expect(cf).toMatchObject({
      platform: 'codeforces',
      status: 'ok',
      rating: 3750,
      solvedCount: 2,
    });

    const cc = await fetchCompetitiveProfile('codechef', 'gennady', {
      fetchFn: fetchMock,
      now: () => clock,
    });
    expect(cc).toMatchObject({
      platform: 'codechef',
      status: 'ok',
      rating: 2145,
      solvedCount: 184,
    });
  });

  it('handles unknown usernames and upstream timeouts gracefully without throwing', async () => {
    const notFoundFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: { matchedUser: null } }), { status: 200 }),
    );
    const nf = await fetchCompetitiveProfile('leetcode', 'ghost-user', {
      fetchFn: notFoundFetch,
    });
    expect(nf.status).toBe('not_found');
    expect(nf.error).toMatch(/was not found/i);

    const timeoutFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('TimeoutError'));
    const unavail = await fetchCompetitiveProfile('codeforces', 'slow-handle', {
      fetchFn: timeoutFetch,
    });
    expect(unavail.status).toBe('unavailable');
    expect(unavail.error).toMatch(/temporarily unavailable/i);
  });
});
