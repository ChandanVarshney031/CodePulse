import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { clearCompetitiveProfileCache } from '@/lib/analytics/competitive-programming';

describe('GET /api/competitive-programming (#8408)', () => {
  beforeEach(() => {
    clearCompetitiveProfileCache();
    vi.restoreAllMocks();
  });

  it('returns 400 when handles are missing or invalid before upstream requests', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');

    const emptyRes = await GET(new Request('http://localhost:3000/api/competitive-programming'));
    expect(emptyRes.status).toBe(400);

    const badRes = await GET(
      new Request('http://localhost:3000/api/competitive-programming?leetcode=https://leetcode.com/foo'),
    );
    expect(badRes.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns solved count & rating with Cache-Control and isolates upstream failures per platform', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('leetcode.com/graphql')) {
        return new Response(
          JSON.stringify({
            data: {
              matchedUser: {
                username: 'ada_lc',
                submitStatsGlobal: { acSubmissionNum: [{ difficulty: 'All', count: 310 }] },
              },
              userContestRanking: { rating: 2240 },
            },
          }),
          { status: 200 },
        );
      }
      throw new Error('Upstream timeout');
    });

    try {
      const res = await GET(
        new Request(
          'http://localhost:3000/api/competitive-programming?leetcode=ada_lc&codeforces=ada_cf',
        ),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toContain('s-maxage=1800');
      const body = await res.json();
      expect(body.profiles).toHaveLength(2);
      expect(body.profiles[0]).toMatchObject({
        platform: 'leetcode',
        status: 'ok',
        rating: 2240,
        solvedCount: 310,
      });
      expect(body.profiles[1]).toMatchObject({
        platform: 'codeforces',
        status: 'unavailable',
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
