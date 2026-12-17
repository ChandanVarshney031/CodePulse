import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mockGetUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/lib/commentary/commentaryAgent', () => ({
  streamCommentaryChunks: async function* () {
    yield { text: 'Live commentary line', timestamp: Date.now() };
  },
}));

describe('POST /api/commentary/stream auth & rate limit (#7882)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when caller is unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/commentary/stream', {
        method: 'POST',
        body: JSON.stringify({ event: { matchId: 'm1' } }),
      })
    );

    expect(res.status).toBe(401);
  });

  it('streams commentary for authenticated users and throttles with 429 above per-user cap', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'rate-limit-user' } },
      error: null,
    });

    for (let i = 0; i < 20; i++) {
      const res = await POST(
        new NextRequest('http://localhost:3000/api/commentary/stream', {
          method: 'POST',
          body: JSON.stringify({ event: { matchId: `m-${i}` } }),
        })
      );
      expect(res.status).toBe(200);
    }

    const throttled = await POST(
      new NextRequest('http://localhost:3000/api/commentary/stream', {
        method: 'POST',
        body: JSON.stringify({ event: { matchId: 'm-21' } }),
      })
    );
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get('Retry-After')).toBeTruthy();
  });
});
