import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';

const mockGetUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

describe('/api/v1/mentorship/request (#7888)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated GET and POST requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const getRes = await GET();
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new NextRequest('http://localhost/api/v1/mentorship/request', {
        method: 'POST',
        body: JSON.stringify({
          mentorId: 'm1',
          projectGoals: 'Learn Rust',
          expectedHours: 4,
          message: 'Hi',
        }),
      }),
    );
    expect(postRes.status).toBe(401);
  });

  it('persists authenticated request scoped to signed-in user without Math.random', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'user-mentee-1',
          email: 'mentee@codepulse.io',
          user_metadata: { user_name: 'mentee1' },
        },
      },
      error: null,
    });

    const postRes = await POST(
      new NextRequest('http://localhost/api/v1/mentorship/request', {
        method: 'POST',
        body: JSON.stringify({
          mentorId: 'm1',
          mentorUsername: 'elena_rust',
          projectGoals: 'Learn Rust async',
          expectedHours: 6,
          message: 'Would love feedback on Tokio patterns.',
        }),
      }),
    );
    expect(postRes.status).toBe(201);
    const created = await postRes.json();
    expect(created.data.menteeUsername).toBe('mentee1');
    expect(created.data.id).toMatch(/^req-/);

    const getRes = await GET();
    expect(getRes.status).toBe(200);
    const list = await getRes.json();
    expect(list.data.length).toBeGreaterThanOrEqual(1);
    expect(list.data[0].menteeId).toBe('user-mentee-1');
  });
});
