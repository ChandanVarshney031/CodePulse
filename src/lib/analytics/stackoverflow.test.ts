import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearStackOverflowCache,
  fetchStackOverflowProfile,
  isValidStackOverflowUserId,
  readLinkedStackOverflowId,
  writeLinkedStackOverflowId,
} from './stackoverflow';

describe('Stack Overflow analytics integration (#8409)', () => {
  beforeEach(() => {
    clearStackOverflowCache();
    localStorage.clear();
  });

  it('validates Stack Overflow user IDs and supports link/unlink persistence', () => {
    expect(isValidStackOverflowUserId('22656')).toBe(true);
    expect(isValidStackOverflowUserId('  12345  ')).toBe(true);
    expect(isValidStackOverflowUserId('0')).toBe(false);
    expect(isValidStackOverflowUserId('abc')).toBe(false);
    expect(isValidStackOverflowUserId(null)).toBe(false);

    expect(readLinkedStackOverflowId()).toBeNull();
    writeLinkedStackOverflowId('22656');
    expect(readLinkedStackOverflowId()).toBe('22656');
    writeLinkedStackOverflowId(null);
    expect(readLinkedStackOverflowId()).toBeNull();
  });

  it('fetches reputation, badge counts, and top 3 tags and caches within TTL', async () => {
    let clock = 1_000_000;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/top-tags')) {
        return new Response(
          JSON.stringify({
            items: [
              { tag_name: 'c#', answer_score: 50000, answer_count: 4200 },
              { tag_name: 'java', answer_score: 21000, answer_count: 1500 },
              { tag_name: 'linq', answer_score: 12000, answer_count: 900 },
              { tag_name: 'extra-ignored', answer_score: 10, answer_count: 1 },
            ],
            quota_remaining: 280,
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              user_id: 22656,
              display_name: 'Jon Skeet',
              reputation: 1485000,
              badge_counts: { gold: 870, silver: 9200, bronze: 9300 },
              link: 'https://stackoverflow.com/users/22656/jon-skeet',
            },
          ],
          quota_remaining: 281,
        }),
        { status: 200 },
      );
    });

    const first = await fetchStackOverflowProfile('22656', {
      fetchFn: fetchMock,
      ttlMs: 60_000,
      now: () => clock,
    });

    expect(first).toEqual({
      userId: '22656',
      displayName: 'Jon Skeet',
      reputation: 1485000,
      badges: { gold: 870, silver: 9200, bronze: 9300 },
      topTags: [
        { name: 'c#', answerScore: 50000, answerCount: 4200 },
        { name: 'java', answerScore: 21000, answerCount: 1500 },
        { name: 'linq', answerScore: 12000, answerCount: 900 },
      ],
      profileUrl: 'https://stackoverflow.com/users/22656/jon-skeet',
      cached: false,
      quotaExhausted: false,
      quotaRemaining: 280,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Subsequent call within TTL uses cache with zero extra API calls
    clock += 10_000;
    const second = await fetchStackOverflowProfile('22656', {
      fetchFn: fetchMock,
      ttlMs: 60_000,
      now: () => clock,
    });
    expect(second.cached).toBe(true);
    expect(second.reputation).toBe(1485000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('serves cached data or graceful fallback state on quota exhaustion instead of throwing', async () => {
    let clock = 2_000_000;

    const okFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/top-tags')) {
        return new Response(
          JSON.stringify({ items: [{ tag_name: 'typescript', answer_score: 400, answer_count: 35 }], quota_remaining: 5 }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          items: [{ user_id: 99, display_name: 'Ada', reputation: 9800, badge_counts: { gold: 2, silver: 10, bronze: 25 } }],
          quota_remaining: 6,
        }),
        { status: 200 },
      );
    });

    await fetchStackOverflowProfile('99', {
      fetchFn: okFetch,
      ttlMs: 1_000,
      now: () => clock,
    });

    // Advance past TTL and simulate quota exhaustion (HTTP 429) -> returns stale cache + quotaExhausted=true
    clock += 5_000;
    const throttledFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('Too Many Requests', { status: 429 }));

    const cachedFallback = await fetchStackOverflowProfile('99', {
      fetchFn: throttledFetch,
      ttlMs: 1_000,
      now: () => clock,
    });
    expect(cachedFallback.cached).toBe(true);
    expect(cachedFallback.quotaExhausted).toBe(true);
    expect(cachedFallback.reputation).toBe(9800);

    // Uncached account ID during quota exhaustion returns graceful fallback state without throwing
    const coldFallback = await fetchStackOverflowProfile('777', {
      fetchFn: throttledFetch,
      now: () => clock,
    });
    expect(coldFallback.quotaExhausted).toBe(true);
    expect(coldFallback.reputation).toBeNull();
    expect(coldFallback.fallbackReason).toMatch(/quota/i);
  });
});
