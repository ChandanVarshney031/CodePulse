import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { clearStackOverflowCache } from '@/lib/analytics/stackoverflow';

describe('GET /api/stackoverflow/[userId] (#8409)', () => {
  beforeEach(() => {
    clearStackOverflowCache();
    vi.restoreAllMocks();
  });

  it('rejects non-numeric user IDs with 400 before external fetches', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    const res = await GET(new Request('http://localhost:3000/api/stackoverflow/invalid-id'), {
      params: Promise.resolve({ userId: 'invalid-id' }),
    });
    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns cached 200 payload on valid Stack Overflow user ID', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/top-tags')) {
        return new Response(
          JSON.stringify({ items: [{ tag_name: 'python', answer_score: 100, answer_count: 15 }], quota_remaining: 200 }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          items: [{ user_id: 42, display_name: 'Dev42', reputation: 4200, badge_counts: { gold: 1, silver: 5, bronze: 12 } }],
          quota_remaining: 201,
        }),
        { status: 200 },
      );
    });

    const res = await GET(new Request('http://localhost:3000/api/stackoverflow/42'), {
      params: Promise.resolve({ userId: '42' }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=1800');
    const body = await res.json();
    expect(body.reputation).toBe(4200);
    expect(body.badges).toEqual({ gold: 1, silver: 5, bronze: 12 });
    expect(body.topTags).toEqual([{ name: 'python', answerScore: 100, answerCount: 15 }]);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
