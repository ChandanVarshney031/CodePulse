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

describe('/api/v1/mentorship/become-mentor (#7888)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const res = await POST(
      new NextRequest('http://localhost/api/v1/mentorship/become-mentor', {
        method: 'POST',
        body: JSON.stringify({ isMentor: true, availableSlots: 3 }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it('validates slots and allows authenticated mentor toggle', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-mentor-1' } },
      error: null,
    });

    const badRes = await POST(
      new NextRequest('http://localhost/api/v1/mentorship/become-mentor', {
        method: 'POST',
        body: JSON.stringify({ isMentor: true, availableSlots: 999 }),
      }),
    );
    expect(badRes.status).toBe(400);

    const okRes = await POST(
      new NextRequest('http://localhost/api/v1/mentorship/become-mentor', {
        method: 'POST',
        body: JSON.stringify({ isMentor: true, availableSlots: 4 }),
      }),
    );
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json).toMatchObject({ success: true, isMentor: true, availableSlots: 4 });
  });
});
